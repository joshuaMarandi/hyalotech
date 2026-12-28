import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { diagnosePhoto } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";

const MEDIA_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * POST /api/v1/pest-scans/:id/diagnose
 * Runs the AI diagnosis for a scan the caller can see. The answer is final:
 * no agronomist approval (D-060). When the AI cannot answer, the scan stays
 * "pending" and the caller gets a clear reason so it can try again.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireApiPermission(request, "pest_scans", "view");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(404, "not_found", "Scan not found");

  // Access is checked with the caller's own client so RLS decides.
  const { data: scan, error } = await guard.ctx.supabase
    .from("pest_scans")
    .select("id, crop, photo_path, status")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return apiError(500, "server_error", error.message);
  if (!scan) return apiError(404, "not_found", "Scan not found");
  if (scan.status === "confirmed" || scan.status === "corrected") return apiError(409, "conflict", "This scan has already been reviewed");
  if (!scan.photo_path) return apiError(422, "validation", "The scan has no photo");

  const admin = createAdminClient();
  const ext = scan.photo_path.split(".").pop()?.toLowerCase() ?? "";
  const mediaType = MEDIA_TYPES[ext as keyof typeof MEDIA_TYPES];
  const [file, library] = await Promise.all([
    admin.storage.from("pest-scans").download(scan.photo_path),
    admin.from("pest_library").select("id, code, name_en, kind, crops").eq("is_active", true),
  ]);
  if (library.error) return apiError(500, "server_error", library.error.message);
  if (file.error || !file.data) return apiError(422, "validation", "The photo could not be read");
  if (!mediaType || file.data.size > MAX_BYTES) return apiError(422, "validation", "Photos must be JPEG, PNG or WebP up to 5 MB");

  // Only entries for this crop (or for any crop) are offered to the model.
  const entries = library.data.filter((l) => !scan.crop || l.crops.length === 0 || l.crops.includes(scan.crop));
  const data = Buffer.from(await file.data.arrayBuffer()).toString("base64");
  const result = await diagnosePhoto({ data, mediaType }, { crop: scan.crop, library: entries }, guard.ctx.user.id, scan.id);

  const update =
    result.status === "ok"
      ? (() => {
          const top = result.value.candidates[0];
          const topId = top ? (entries.find((e) => e.code === top.code)?.id ?? null) : null;
          return {
            candidates: result.value.candidates as unknown as Json,
            top_library_id: topId,
            confidence: top ? Math.round(top.confidence * 1000) / 1000 : null,
            visible_signs: result.value.visible_signs || null,
            ai_status: "ok",
            status: "diagnosed",
          };
        })()
      : {
          candidates: [] as Json,
          top_library_id: null,
          confidence: null,
          ai_status: result.reason === "error" || result.reason === "refused" ? "error" : "unavailable",
          status: "pending",
        };

  // AI fields are server-only; the caller's access was checked above.
  const saved = await admin.from("pest_scans").update(update).eq("id", scan.id).select("id, status, ai_status, confidence, candidates, top_library_id").single();
  if (saved.error) return apiError(500, "server_error", saved.error.message);
  if (result.status !== "ok") {
    const reason = result.reason;
    const message =
      reason === "disabled"
        ? "The AI scan is not set up on the server yet. Ask the administrator to add an AI key."
        : reason === "rate_limited"
          ? "Too many scans in the last hour. Try again later."
          : reason === "refused"
            ? "The AI could not read this photo. Take a closer, clear photo of the affected leaves and try again."
            : "The AI did not answer in time. Check the connection and try again.";
    return NextResponse.json({ data: saved.data, error: { code: `ai_${reason}`, message } });
  }
  return NextResponse.json({ data: saved.data });
}
