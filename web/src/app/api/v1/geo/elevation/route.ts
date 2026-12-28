import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";

/**
 * Digital elevation model used when the device gives no GPS altitude.
 * Default: Open Topo Data with SRTM 30 m (free, one request a second).
 * Set ELEVATION_API_URL to another Open Topo Data compatible dataset URL.
 */
const ELEVATION_URL = process.env.ELEVATION_API_URL || "https://api.opentopodata.org/v1/srtm30m";

let lastLookup = 0;
const cache = new Map<string, number>();

/** GET /api/v1/geo/elevation?lat=..&lng=..  Height above sea level (m) of a point, from the elevation model. */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return apiError(400, "validation", "lat and lng are required");
  }
  // About 11 m: points closer than that share a reading.
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit !== undefined) return NextResponse.json({ data: { altitude_m: hit, source: "elevation_model" } });

  const wait = lastLookup + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastLookup = Date.now();
  try {
    const res = await fetch(`${ELEVATION_URL}?locations=${lat},${lng}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) return apiError(502, "server_error", "The elevation service did not answer");
    const body = (await res.json()) as { results?: { elevation: number | null }[] };
    const elevation = body.results?.[0]?.elevation;
    if (elevation === null || elevation === undefined || !Number.isFinite(elevation)) return apiError(404, "not_found", "No elevation for this point");
    const altitude = Math.round(elevation * 10) / 10;
    if (cache.size > 5000) cache.clear();
    cache.set(key, altitude);
    return NextResponse.json({ data: { altitude_m: altitude, source: "elevation_model" } });
  } catch {
    return apiError(502, "server_error", "The elevation service did not answer");
  }
}
