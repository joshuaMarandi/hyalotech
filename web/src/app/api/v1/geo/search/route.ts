import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";

/** Nominatim allows one request a second; requests are spaced on this server. */
let lastLookup = 0;
const cache = new Map<string, { at: number; rows: Place[] }>();
type Place = { label: string; lat: number; lng: number };

/**
 * GET /api/v1/geo/search?q=text
 * Address search in Tanzania for placing a point (agro dealer shops). Only the
 * typed text is sent to OpenStreetMap; results are cached for a day.
 */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 160);
  if (q.length < 3) return apiError(400, "validation", "Type at least 3 characters");
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 86_400_000) return NextResponse.json({ data: hit.rows });

  const wait = lastLookup + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastLookup = Date.now();
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "tz");
  url.searchParams.set("limit", "6");
  const contact = process.env.GEOCODER_CONTACT;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": `farm-platform-geocoder/1.0${contact ? ` (${contact})` : ""}`, "Accept-Language": "en" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return apiError(502, "server_error", "The address search is not available now");
    const rows = ((await res.json()) as { display_name: string; lat: string; lon: string }[])
      .map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }))
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), rows });
    return NextResponse.json({ data: rows });
  } catch {
    return apiError(504, "server_error", "The address search did not answer in time");
  }
}
