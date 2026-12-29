import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";
import { ImageryError, imageryEnabled, pickScene, providerLabel, searchScenes, underLimit } from "@/lib/imagery";
import { readImagerySettings } from "@/lib/imagery/settings";

/**
 * GET /api/v1/imagery/scenes?bbox=w,s,e,n
 * Sentinel-2 image dates over the box for the last year, newest first, and
 * the one to show by default (newest under the cloud limit, preferring the
 * recent window).
 */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  if (!imageryEnabled()) return NextResponse.json({ data: { enabled: false } });
  const parts = (request.nextUrl.searchParams.get("bbox") ?? "").split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return apiError(400, "validation", "bbox=w,s,e,n is required");
  const [w, s, e, n] = parts;
  if (w >= e || s >= n || e - w > 2 || n - s > 2 || w < 28 || e > 42 || s < -13 || n > 0) {
    return apiError(400, "validation", "Zoom in: the box must be inside Tanzania and under 2 degrees across");
  }
  if (!underLimit(`scenes:${ctx.user.id}`, 120, 3600_000)) return apiError(429, "rate_limited", "Too many requests, try again later");
  const settings = await readImagerySettings(ctx.supabase);
  try {
    const scenes = await searchScenes([w, s, e, n], 365);
    const pick = pickScene(scenes, settings.max_cloud, settings.recent_days);
    return NextResponse.json({
      data: { enabled: true, provider: providerLabel(), settings, scenes, pick: pick ? { ...pick.scene, recent: pick.recent } : null },
    });
  } catch (err) {
    const kind = err instanceof ImageryError ? err.kind : "upstream";
    return apiError(502, "server_error", kind === "auth" ? "The imagery service refused our key" : "The imagery service did not answer");
  }
}
