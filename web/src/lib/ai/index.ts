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
  scanChatSystem,
  type Diagnosis,
  type DiagnosisInput,
  type ExplanationInput,
  type ScanChatContext,
} from "./prompts";

export { LOW_CONFIDENCE, type Diagnosis } from "./prompts";

/**
 * AI adapter (docs/decisions.md D-035).
 *
 *   AI_TEXT_PROVIDER    anthropic | gemini | none   (explanations, scan chat)
 *   AI_VISION_PROVIDER  anthropic | gemini | none   (pest scan diagnosis)
 *   AI_MODEL            model id; default claude-opus-5-5 (anthropic) or gemini-2.5-flash (gemini)
 *   ANTHROPIC_API_KEY   server only; never sent to the app or the browser
 *   GEMINI_API_KEY      server only; Google AI Studio key (has a free tier)
 *
 * When a provider is not set, the one with a key is used (Anthropic first).
 * No key, or "none", means no AI: the caller uses its fallback (template
 * explanation, or a clear message on the scan). Every call, including
 * fallbacks and rate limits, is logged in ai_calls without prompt text or
 * personal data.
 */

export type AiKind = "explanation" | "diagnosis" | "chat";
type Outcome = "ok" | "error" | "fallback" | "rate_limited";

type Provider = "anthropic" | "gemini" | "none";
const DEFAULT_MODEL: Record<Exclude<Provider, "none">, string> = { anthropic: "claude-opus-5-5", gemini: "gemini-2.5-flash" };
/** Calls per user per hour. */
export const RATE_LIMITS: Record<AiKind, number> = { explanation: 30, diagnosis: 20, chat: 60 };
const TIMEOUT_MS = 60_000;

function provider(kind: AiKind): Provider {
  const setting = (kind === "diagnosis" ? process.env.AI_VISION_PROVIDER : process.env.AI_TEXT_PROVIDER)?.trim().toLowerCase();
  if (setting === "none") return "none";
  if (setting === "anthropic") return process.env.ANTHROPIC_API_KEY ? "anthropic" : "none";
  if (setting === "gemini") return process.env.GEMINI_API_KEY ? "gemini" : "none";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return process.env.GEMINI_API_KEY ? "gemini" : "none";
}

export function aiEnabled(kind: AiKind): boolean {
  return provider(kind) !== "none";
}

const modelFor = (p: Provider) => (p === "none" ? null : process.env.AI_MODEL || DEFAULT_MODEL[p]);

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ maxRetries: 2, timeout: TIMEOUT_MS }));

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
        model: modelFor(provider(entry.kind)),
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

class GeminiError extends Error {}

function errorText(e: unknown): string {
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return "provider timeout";
  if (e instanceof Anthropic.RateLimitError) return "provider rate limit";
  if (e instanceof Anthropic.AuthenticationError) return "provider authentication failed";
  if (e instanceof Anthropic.APIError) return `provider error ${e.status ?? ""}`.trim();
  return e instanceof Error ? e.message : "unknown error";
}

type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };
type GeminiTurn = { role: "user" | "model"; parts: GeminiPart[] };

/** One Gemini generateContent call over REST (no SDK). Returns the text and token counts. */
async function gemini(system: string, contents: GeminiTurn[], json: boolean) {
  const p = "gemini" as const;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelFor(p)!)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { maxOutputTokens: 4000, ...(json ? { responseMimeType: "application/json" } : {}) },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    error?: { message?: string; status?: string };
  } | null;
  if (!res.ok) throw new GeminiError(`provider error ${res.status}${body?.error?.status ? ` ${body.error.status}` : ""}`);
  const cand = body?.candidates?.[0];
  const text = cand?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
  const refused = Boolean(body?.promptFeedback?.blockReason) || cand?.finishReason === "SAFETY";
  const usage = { input_tokens: body?.usageMetadata?.promptTokenCount ?? 0, output_tokens: body?.usageMetadata?.candidatesTokenCount ?? 0 };
  return { text, refused, usage };
}

/** Pulls the first JSON object out of a model's text answer. */
function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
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
    if (provider(kind) === "gemini") {
      const parts: GeminiPart[] = content.map((c) =>
        c.type === "image" && c.source.type === "base64"
          ? { inline_data: { mime_type: c.source.media_type, data: c.source.data } }
          : { text: c.type === "text" ? c.text : "" },
      );
      const schemaHint = `\n\nAnswer with one JSON object only, matching this JSON schema:\n${JSON.stringify(z.toJSONSchema(schema))}`;
      const r = await gemini(system + schemaHint, [{ role: "user", parts }], true);
      const latencyMs = Date.now() - started;
      const parsed = r.refused ? null : schema.safeParse(parseJson(r.text));
      if (!parsed?.success) {
        await log({ kind, outcome: "error", userId, subject, latencyMs, usage: r.usage, error: r.refused ? "refusal" : "no output" });
        return { status: "unavailable", reason: r.refused ? "refused" : "error" };
      }
      await log({ kind, outcome: "ok", userId, subject, latencyMs, usage: r.usage });
      return { status: "ok", value: parsed.data as z.infer<S> };
    }
    const response = await anthropic().beta.messages.parse({
      model: modelFor("anthropic")!,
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

/** Plain-text multi-turn answer (scan chat), or unavailable. */
async function chatRun(
  userId: string,
  subject: LogEntry["subject"],
  system: string,
  turns: { role: "user" | "assistant"; content: string }[],
): Promise<AiResult<string>> {
  const kind: AiKind = "chat";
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
    let text = "";
    let refused = false;
    let usage = { input_tokens: 0, output_tokens: 0 };
    if (provider(kind) === "gemini") {
      const r = await gemini(system, turns.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })), false);
      ({ text, refused, usage } = r);
    } else {
      const response = await anthropic().messages.create({
        model: modelFor("anthropic")!,
        max_tokens: 1500,
        system,
        messages: turns.map((m) => ({ role: m.role, content: m.content })),
      });
      text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      refused = response.stop_reason === "refusal";
      usage = { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens };
    }
    const latencyMs = Date.now() - started;
    text = text.trim();
    if (refused || !text) {
      await log({ kind, outcome: "error", userId, subject, latencyMs, usage, error: refused ? "refusal" : "no output" });
      return { status: "unavailable", reason: refused ? "refused" : "error" };
    }
    await log({ kind, outcome: "ok", userId, subject, latencyMs, usage });
    return { status: "ok", value: text.slice(0, 4000) };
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

/** Answer to a follow-up question about a diagnosed scan, or unavailable. */
export async function chatAboutScan(
  context: ScanChatContext,
  turns: { role: "user" | "assistant"; content: string }[],
  userId: string,
  scanId: string,
): Promise<AiResult<string>> {
  return chatRun(userId, { table: "pest_scans", id: scanId }, scanChatSystem(context), turns);
}
