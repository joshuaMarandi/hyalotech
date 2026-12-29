import { type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";
import { imageryEnabled, renderTile, underLimit, type ImageryLayer } from "@/lib/imagery";

const LAYERS: ImageryLayer[] = ["true_color", "ndvi"];

/**
 * GET /api/v1/imagery/tiles/{true_color|ndvi}/{YYYY-MM-DD}/{z}/{x}/{y}
 * One 256 px map tile of the Sentinel-2 image of that day, drawn by the
 * provider. Only from zoom 10 in, so a whole region is never requested.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ layer: string; date: string; z: string; x: string; y: string }> }) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  if (!imageryEnabled()) return apiError(404, "not_found", "Imagery is not set up");
  const p = await params;
  const z = Number(p.z);
  const x = Number(p.x);
  const y = Number(p.y.replace(/\.png$/, ""));
  if (!LAYERS.includes(p.layer as ImageryLayer) || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return apiError(400, "validation", "Unknown layer or date");
  if (![z, x, y].every(Number.isInteger) || z < 10 || z > 16 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
    return apiError(400, "validation", "Tile out of range");
  }
  if (!underLimit(`tiles:${ctx.user.id}`, 1500, 3600_000)) return apiError(429, "rate_limited", "Too many tiles, try again later");
  try {
    const png = await renderTile(p.layer as ImageryLayer, p.date, z, x, y);
    return new Response(png, {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=604800, immutable" },
    });
  } catch {
    return apiError(502, "server_error", "The imagery service did not answer");
  }
}
