import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext } from "@/lib/api/context";
import { isPolygon } from "@/lib/geo";
import { ImageryError, imageryEnabled, ndviSeries, underLimit, type NdviPoint, type Polygon } from "@/lib/imagery";

type Series = { key: string; label: string; blockType: string | null; points: NdviPoint[] };

/**
 * GET /api/v1/imagery/ndvi?kind=farm|demo_plot&id=..&days=180
 * Average NDVI inside the boundary for every usable image in the window.
 * For a demonstration plot, one series for the plot and one per mapped
 * block, so treatments can be compared. The boundary is read with the
 * caller's own rights, so only records they may open can be measured.
 */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  if (!imageryEnabled()) return NextResponse.json({ data: { enabled: false, series: [] } });
  const sp = request.nextUrl.searchParams;
  const kind = sp.get("kind");
  const id = sp.get("id") ?? "";
  const days = Math.min(365, Math.max(30, Number(sp.get("days")) || 180));
  if ((kind !== "farm" && kind !== "demo_plot") || !/^[0-9a-f-]{36}$/i.test(id)) return apiError(400, "validation", "kind and id are required");

  const shapes: { key: string; label: string; blockType: string | null; polygon: Polygon }[] = [];
  if (kind === "farm") {
    const { data } = await ctx.supabase.from("farm_plots").select("id, boundary").eq("id", id).maybeSingle();
    if (!data) return apiError(404, "not_found", "Farm not found");
    if (isPolygon(data.boundary)) shapes.push({ key: "farm", label: "", blockType: null, polygon: data.boundary });
  } else {
    const { data } = await ctx.supabase.from("demo_plots").select("id, boundary").eq("id", id).maybeSingle();
    if (!data) return apiError(404, "not_found", "Plot not found");
    if (isPolygon(data.boundary)) shapes.push({ key: "plot", label: "", blockType: null, polygon: data.boundary });
    const { data: blocks } = await ctx.supabase
      .from("demo_plot_blocks")
      .select("id, code, name, block_type, boundary")
      .eq("plot_id", id)
      .order("sort");
    for (const b of blocks ?? []) {
      if (isPolygon(b.boundary)) shapes.push({ key: b.id, label: `${b.code} ${b.name}`, blockType: b.block_type, polygon: b.boundary });
    }
  }
  if (!shapes.length) return NextResponse.json({ data: { enabled: true, mapped: false, series: [] } });
  if (!underLimit(`ndvi:${ctx.user.id}`, 60, 3600_000)) return apiError(429, "rate_limited", "Too many requests, try again later");

  try {
    const series: Series[] = [];
    for (const s of shapes) series.push({ key: s.key, label: s.label, blockType: s.blockType, points: await ndviSeries(`${kind}:${s.key}:${JSON.stringify(s.polygon).length}`, s.polygon, days) });
    return NextResponse.json({ data: { enabled: true, mapped: true, days, series } });
  } catch (err) {
    const k = err instanceof ImageryError ? err.kind : "upstream";
    return apiError(502, "server_error", k === "auth" ? "The imagery service refused our key" : "The imagery service did not answer");
  }
}
