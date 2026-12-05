import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  cleanDiagnosis,
  DIAGNOSIS_SYSTEM,
  EXPLANATION_SYSTEM,
  diagnosisPrompt,
  explanationPrompt,
  type Diagnosis,
  type DiagnosisInput,
  type ExplanationInput,
} from "./prompts";

export { LOW_CONFIDENCE, type Diagnosis } from "./prompts";

/**
 * AI adapter (docs/decisions.md D-035).
 *
 *   AI_TEXT_PROVIDER    anthropic | none   (explanations)
 *   AI_VISION_PROVIDER  anthropic | none   (pest scan diagnosis)
 *   AI_MODEL            model id, default claude-opus-5-5
 *   ANTHROPIC_API_KEY   server only; never sent to the app or the browser
 *
 * A provider set to "none", or "anthropic" without a key, means no AI: the
 * caller uses its deterministic fallback (template explanation, or the scan
 * goes straight to an agronomist). Every call, including fallbacks and rate
 * limits, is logged in ai_calls without prompt text or personal data.
 */

export type AiKind = "explanation" | "diagnosis";
type Outcome = "ok" | "error" | "fallback" | "rate_limited";

const DEFAULT_MODEL = "claude-opus-5-5";
/** Calls per user per hour. */
export const RATE_LIMITS: Record<AiKind, number> = { explanation: 30, diagnosis: 20 };

function provider(kind: AiKind): "anthropic" | "none" {
  const setting = (kind === "explanation" ? process.env.AI_TEXT_PROVIDER : process.env.AI_VISION_PROVIDER) ?? "anthropic";
  if (setting !== "anthropic") return "none";
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : "none";
}

export function aiEnabled(kind: AiKind): boolean {
  return provider(kind) !== "none";
}

const model = () => process.env.AI_MODEL || DEFAULT_MODEL;

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 }));

type LogEntry = {
  kind: AiKind;
  outcome: Outcome;
  userId: string;
  subject?: { table: string; id: string };
  latencyMs?: number;
  usage?: { input_tokens: number; output_tokens: number };
  error?: string;
};

async function log(entry: LogEntry) {
  try {
    await createAdminClient()
      .from("ai_calls")
      .insert({
        kind: entry.kind,
        provider: provider(entry.kind),
        model: provider(entry.kind) === "none" ? null : model(),
        outcome: entry.outcome,
        latency_ms: entry.latencyMs ?? null,
        input_tokens: entry.usage?.input_tokens ?? null,
        output_tokens: entry.usage?.output_tokens ?? null,
        error: entry.error?.slice(0, 500) ?? null,
        subject_table: entry.subject?.table ?? null,
        subject_id: entry.subject?.id ?? null,
        user_id: entry.userId,
      });
  } catch {
    // Logging must never break the user's request.
  }
}

async function withinRateLimit(kind: AiKind, userId: string): Promise<boolean> {
  const since = new Date(Date.now() - 60 * 60_000).toISOString();
  const { count } = await createAdminClient()
    .from("ai_calls")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", kind)
    .in("outcome", ["ok", "error"])
    .gte("created_at", since);
  return (count ?? 0) < RATE_LIMITS[kind];
}

function errorText(e: unknown): string {
  if (e instanceof Anthropic.RateLimitError) return "provider rate limit";
  if (e instanceof Anthropic.AuthenticationError) return "provider authentication failed";
  if (e instanceof Anthropic.APIError) return `provider error ${e.status ?? ""}`.trim();
  return e instanceof Error ? e.message : "unknown error";
}

export type AiResult<T> =
  | { status: "ok"; value: T }
  | { status: "unavailable"; reason: "disabled" | "rate_limited" | "error" | "refused" };

/**
 * Runs one structured request. Refusals and provider errors return
 * "unavailable" so the caller falls back; nothing is thrown at the user.
 */
async function run<S extends z.ZodType>(
  kind: AiKind,
  userId: string,
  subject: LogEntry["subject"],
  schema: S,
  system: string,
  content: Anthropic.Beta.Messages.BetaContentBlockParam[],
): Promise<AiResult<z.infer<S>>> {
  if (!aiEnabled(kind)) {
    await log({ kind, outcome: "fallback", userId, subject });
    return { status: "unavailable", reason: "disabled" };
  }
  if (!(await withinRateLimit(kind, userId))) {
    await log({ kind, outcome: "rate_limited", userId, subject });
    return { status: "unavailable", reason: "rate_limited" };
  }
  const started = Date.now();
  try {
    const response = await anthropic().beta.messages.parse({
      model: model(),
      max_tokens: 4000,
      system,
      // A policy decline is re-run on a fallback model chosen by the API.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
      messages: [{ role: "user", content }],
    });
    const latencyMs = Date.now() - started;
    const usage = { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens };
    if (response.stop_reason === "refusal" || response.parsed_output == null) {
      await log({ kind, outcome: "error", userId, subject, latencyMs, usage, error: response.stop_reason ?? "no output" });
      return { status: "unavailable", reason: response.stop_reason === "refusal" ? "refused" : "error" };
    }
    await log({ kind, outcome: "ok", userId, subject, latencyMs, usage });
    return { status: "ok", value: response.parsed_output as z.infer<S> };
  } catch (e) {
    await log({ kind, outcome: "error", userId, subject, latencyMs: Date.now() - started, error: errorText(e) });
    return { status: "unavailable", reason: "error" };
  }
}

const explanationSchema = z.object({ explanation: z.string() });

/** Farmer-facing explanation of a computed plan, or unavailable. */
export async function explainPlan(input: ExplanationInput, userId: string, subjectId?: string): Promise<AiResult<string>> {
  const r = await run(
    "explanation",
    userId,
    subjectId ? { table: "recommendations", id: subjectId } : undefined,
    explanationSchema,
    EXPLANATION_SYSTEM,
    [{ type: "text", text: explanationPrompt(input) }],
  );
  return r.status === "ok" ? { status: "ok", value: r.value.explanation.trim() } : r;
}

const diagnosisSchema = z.object({
  candidates: z.array(z.object({ code: z.string(), confidence: z.number() })),
  visible_signs: z.string(),
});


/** Diagnosis of a scan photo against the library codes, or unavailable. */
export async function diagnosePhoto(
  image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" },
  input: DiagnosisInput,
  userId: string,
  scanId: string,
): Promise<AiResult<Diagnosis>> {
  const r = await run("diagnosis", userId, { table: "pest_scans", id: scanId }, diagnosisSchema, DIAGNOSIS_SYSTEM, [
    { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
    { type: "text", text: diagnosisPrompt(input) },
  ]);
  if (r.status !== "ok") return r;
  return { status: "ok", value: cleanDiagnosis(r.value, input.library.map((l) => l.code)) };
}
