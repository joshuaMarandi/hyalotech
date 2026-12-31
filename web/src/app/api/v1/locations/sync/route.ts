import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/lib/api/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { tzChildren, tzRegions } from "@/lib/locations/tz-api";

export const maxDuration = 300;

/**
 * POST /api/v1/locations/sync  (Settings: geography edit)
 * Links every region and district of the Tanzania Locations API to the
 * app's rows, adding the missing ones, so lists can be filtered by any
 * region or district. Wards and streets are added when they are picked.
 */
export async function POST(request: NextRequest) {
  const g = await requireApiPermission(request, "settings", "edit");
  if (!g.ok) return g.response;
  const db = createAdminClient();
  let regions = 0;
  let districts = 0;
  try {
    for (const r of await tzRegions()) {
      const region = { level: "region", url: r.url, name: r.name, post_code: r.post_code ?? null };
      const { error: re } = await db.rpc("link_tz_location", { p_chain: [region] });
      if (re) throw re;
      regions++;
      // About 8 requests a second, under the API's limit.
      await new Promise((ok) => setTimeout(ok, 120));
      for (const d of await tzChildren(r.url)) {
        const { error } = await db.rpc("link_tz_location", { p_chain: [region, { level: "district", url: d.url, name: d.name, post_code: d.post_code ?? null }] });
        if (error) throw error;
        districts++;
      }
    }
  } catch (e) {
    return NextResponse.json({ error: { code: "server_error", message: (e as Error).message, regions, districts } }, { status: 502 });
  }
  return NextResponse.json({ data: { regions, districts } });
}
