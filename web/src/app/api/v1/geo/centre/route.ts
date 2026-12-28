import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";
import { createAdminClient } from "@/lib/supabase/admin";

const LEVELS = { region: "regions", district: "districts", ward: "wards" } as const;
type Level = keyof typeof LEVELS;
const ZOOM: Record<Level, number> = { region: 8, district: 10, ward: 13 };

/** Nominatim allows one request a second; requests are spaced on this server. */
let lastLookup = 0;

async function lookup(query: string): Promise<{ lat: number; lng: number } | null> {
  const wait = lastLookup + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastLookup = Date.now();
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "tz");
  url.searchParams.set("limit", "1");
  const contact = process.env.GEOCODER_CONTACT;
  const res = await fetch(url, {
    headers: { "User-Agent": `farm-platform-geocoder/1.0${contact ? ` (${contact})` : ""}`, "Accept-Language": "en" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as { lat: string; lon: string }[];
  const first = rows[0];
  if (!first) return null;
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/**
 * GET /api/v1/geo/centre?level=region|district|ward&id=N
 * Centre of an area, so the map can move there. Looked up once from
 * OpenStreetMap (only the place names are sent) and kept in the database.
 */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const level = request.nextUrl.searchParams.get("level") as Level | null;
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!level || !(level in LEVELS) || !Number.isInteger(id) || id <= 0) return apiError(400, "validation", "level and id are required");

  const admin = createAdminClient();
  let names: string[] = [];
  let centre: { lat: number; lng: number } | null = null;
  if (level === "region") {
    const { data } = await admin.from("regions").select("name, centre_lat, centre_lng").eq("id", id).maybeSingle();
    if (!data) return apiError(404, "not_found", "Unknown area");
    names = [`${data.name} Region`];
    if (data.centre_lat !== null && data.centre_lng !== null) centre = { lat: Number(data.centre_lat), lng: Number(data.centre_lng) };
  } else if (level === "district") {
    const { data } = await admin.from("districts").select("name, centre_lat, centre_lng, regions(name)").eq("id", id).maybeSingle();
    if (!data) return apiError(404, "not_found", "Unknown area");
    names = [data.name, `${data.regions?.name ?? ""} Region`];
    if (data.centre_lat !== null && data.centre_lng !== null) centre = { lat: Number(data.centre_lat), lng: Number(data.centre_lng) };
  } else {
    const { data } = await admin.from("wards").select("name, centre_lat, centre_lng, districts(name, regions(name))").eq("id", id).maybeSingle();
    if (!data) return apiError(404, "not_found", "Unknown area");
    names = [data.name, data.districts?.name ?? "", `${data.districts?.regions?.name ?? ""} Region`];
    if (data.centre_lat !== null && data.centre_lng !== null) centre = { lat: Number(data.centre_lat), lng: Number(data.centre_lng) };
  }

  if (!centre) {
    try {
      // Most specific first; fall back to the name without the parent levels.
      centre = (await lookup([...names, "Tanzania"].filter(Boolean).join(", "))) ?? (await lookup(`${names[0]}, Tanzania`));
    } catch {
      centre = null;
    }
    if (!centre) return apiError(404, "not_found", "Area not found on the map");
    await admin.from(LEVELS[level]).update({ centre_lat: Number(centre.lat.toFixed(6)), centre_lng: Number(centre.lng.toFixed(6)) }).eq("id", id);
  }
  return NextResponse.json({ data: { ...centre, zoom: ZOOM[level] } });
}
