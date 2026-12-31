import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, getApiContext } from "@/lib/api/context";
import { underLimit } from "@/lib/api/limit";
import { LocationError, resolveLocation } from "@/lib/locations/resolve";

const body = z.object({ url: z.string().min(9).max(300), street_name: z.string().max(120).nullish() });

/**
 * POST /api/v1/locations/resolve  {url, street_name?}
 * The place picked from the Tanzania Locations API (its deepest url, or a
 * ward plus a street typed by hand), checked against the API and linked to
 * the app's region, district, ward and village rows. Returns their ids.
 */
export async function POST(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(400, "validation", "url is required");
  if (!underLimit(`loc:${ctx.user.id}`, 300, 3600_000)) return apiError(429, "rate_limited", "Too many requests, try again later");
  try {
    const { ids, chain } = await resolveLocation(parsed.data.url, parsed.data.street_name);
    return NextResponse.json({ data: { ...ids, chain } });
  } catch (e) {
    if (e instanceof LocationError) {
      return apiError(e.code === "invalid" ? 400 : e.code === "not_found" ? 404 : 502, e.code === "invalid" ? "validation" : e.code === "not_found" ? "not_found" : "server_error", e.message);
    }
    return apiError(500, "server_error", "Could not save the place");
  }
}
