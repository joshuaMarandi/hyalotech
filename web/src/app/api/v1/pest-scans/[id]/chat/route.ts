import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { chatAboutScan } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";

const bodySchema = z.object({ message: z.string().trim().min(1).max(1000), language: z.enum(["en", "sw"]).default("en") });

/**
 * POST /api/v1/pest-scans/:id/chat  { message, language }
 * Saves the question, asks the AI about the scan's diagnosis and saves the answer.
 * Only the crop, the diagnosis and the library guidance are sent to the provider.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireApiPermission(request, "pest_scans", "view");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(404, "not_found", "Scan not found");
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(422, "validation", "Write a question of up to 1000 characters");
  const db = guard.ctx.supabase;

  const { data: scan, error } = await db
    .from("pest_scans")
    .select("id, crop, status, candidates, visible_signs")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return apiError(500, "server_error", error.message);
  if (!scan) return apiError(404, "not_found", "Scan not found");
  if (scan.status === "pending") return apiError(409, "conflict", "Run the scan first");

  const question = await db.from("pest_scan_messages").insert({ scan_id: id, role: "user", content: parsed.data.message }).select("*").single();
  if (question.error) return apiError(500, "server_error", question.error.message);

  const candidates = (Array.isArray(scan.candidates) ? scan.candidates : []) as { code: string; confidence: number }[];
  const sw = parsed.data.language === "sw";
  const [library, history] = await Promise.all([
    candidates.length
      ? db.from("pest_library").select("code, kind, name_en, name_sw, symptoms_en, symptoms_sw, control_en, control_sw, prevention_en, prevention_sw").in("code", candidates.map((c) => c.code))
      : Promise.resolve({ data: [], error: null }),
    db.from("pest_scan_messages").select("role, content").eq("scan_id", id).order("id", { ascending: false }).limit(20),
  ]);
  if (library.error) return apiError(500, "server_error", library.error.message);
  if (history.error) return apiError(500, "server_error", history.error.message);

  const diagnosis = candidates.map((c) => {
    const l = library.data?.find((x) => x.code === c.code);
    return {
      name: (sw ? l?.name_sw : l?.name_en) ?? c.code,
      kind: l?.kind ?? "",
      confidence: c.confidence,
      symptoms: sw ? l?.symptoms_sw : l?.symptoms_en,
      management: l ? [sw ? l.prevention_sw : l.prevention_en, sw ? l.control_sw : l.control_en].filter(Boolean).join(" ") : null,
    };
  });
  const turns = (history.data ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  const answer = await chatAboutScan({ language: parsed.data.language, crop: scan.crop, visible_signs: scan.visible_signs, diagnosis }, turns, guard.ctx.user.id, id);

  if (answer.status !== "ok") {
    return NextResponse.json({ data: { question: question.data, answer: null }, error: { code: `ai_${answer.reason}`, message: "The AI could not answer now" } });
  }
  // Answers are written by the server only.
  const saved = await createAdminClient().from("pest_scan_messages").insert({ scan_id: id, role: "assistant", content: answer.value, created_by: null }).select("*").single();
  if (saved.error) return apiError(500, "server_error", saved.error.message);
  return NextResponse.json({ data: { question: question.data, answer: saved.data } });
}
