import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ancestorUrls, levelOf, tzGet, type TzDetail, type TzLevel } from "./tz-api";

export type LocationIds = { region_id: number | null; district_id: number | null; ward_id: number | null; village_id: number | null };
export type ChainItem = { level: TzLevel; url: string | null; name: string; post_code: string | null };

export class LocationError extends Error {
  constructor(
    public code: "invalid" | "not_found" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Checks a place against the Tanzania Locations API and links it to the
 * app's own rows (adding them when new). `url` is the deepest level picked;
 * `streetName` is a street typed by hand under the ward in `url`.
 */
export async function resolveLocation(url: string, streetName?: string | null): Promise<{ ids: LocationIds; chain: ChainItem[] }> {
  const level = levelOf(url);
  if (!level) throw new LocationError("invalid", "Not a location url");
  const typed = streetName?.trim() || null;
  if (typed && level !== "ward") throw new LocationError("invalid", "A typed street needs its ward");
  if (typed && typed.length > 120) throw new LocationError("invalid", "The street name is too long");

  const chain: ChainItem[] = [];
  try {
    // All levels at once; tzGet caches each for a day, so a region picked
    // before the district is not fetched again.
    const urls = ancestorUrls(url);
    const details = await Promise.all(urls.map((u) => tzGet<TzDetail>(u)));
    urls.forEach((u, i) => {
      const lv = levelOf(u)!;
      // Streets have no post code of their own; the ward's applies.
      chain.push({ level: lv, url: u, name: details[i].name, post_code: lv === "street" ? null : (details[i].post_code ?? null) });
    });
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 404) throw new LocationError("not_found", "This place is not in the Tanzania Locations API");
    throw new LocationError("unavailable", "The location service did not answer");
  }
  if (typed) chain.push({ level: "street", url: null, name: typed, post_code: null });

  const { data, error } = await createAdminClient().rpc("link_tz_location", { p_chain: chain });
  if (error || !data) throw new LocationError("unavailable", error?.message ?? "Could not save the place");
  return { ids: data as unknown as LocationIds, chain };
}
