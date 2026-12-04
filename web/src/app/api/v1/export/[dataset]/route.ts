import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocale, getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { fileResponse, toCsv, toXlsx, type Cell } from "@/lib/api/spreadsheet";
import { exportableDatasets, type ExportableDataset } from "@/lib/datasets";
import { applyListQuery, paramsToListState, type DatasetDef } from "@/lib/list";

const BATCH = 1000;
const MAX_ROWS = 50_000;

/** GET /api/v1/export/:dataset?format=csv|xlsx&q=&sort=&f.<filter>= */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/v1/export/[dataset]">) {
  const { dataset } = await params;
  if (!(dataset in exportableDatasets)) return apiError(404, "not_found", "Unknown dataset");
  const def = exportableDatasets[dataset as ExportableDataset] as DatasetDef<Record<string, unknown>>;

  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const guard = await requireApiPermission(request, def.module, "export");
  if (!guard.ok) return guard.response;

  // Untyped: dataset tables are chosen at runtime. RLS still applies.
  const db = guard.ctx.supabase as unknown as SupabaseClient;
  const state = paramsToListState(request.nextUrl.searchParams);
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < MAX_ROWS; from += BATCH) {
    const base = db.from(def.table).select(def.select as "*");
    const { data, error } = await applyListQuery<typeof base, Record<string, unknown>>(base, def, state).range(from, from + BATCH - 1);
    if (error) return apiError(500, "server_error", error.message);
    rows.push(...(data as Record<string, unknown>[]));
    if (!data || data.length < BATCH) break;
  }

  const t = await getTranslations();
  // Header keys are declared per dataset; next-intl typing cannot see dynamic keys.
  const translate = (key: string) => t(key as never);
  const extra = def.extraExportColumns ? await def.extraExportColumns(db, state, { locale: await getLocale(), translate }) : [];
  const columns = [...def.exportColumns, ...extra];
  const headers = columns.map((c) => (c.rawHeader ? c.header : t(c.header as never)));
  const body: Cell[][] = rows.map((r) => columns.map((c) => c.value(r)));
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `hyalotech-${def.exportName}-${stamp}.${format}`;

  return format === "csv"
    ? fileResponse(toCsv(headers, body), filename, "csv")
    : fileResponse(await toXlsx(def.exportName, headers, body), filename, "xlsx");
}
