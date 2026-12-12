import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { buildExportTable, columnsParam } from "@/lib/api/export-rows";
import { fileResponse, toCsv, toXlsx } from "@/lib/api/spreadsheet";
import { exportableDatasets, type ExportableDataset } from "@/lib/datasets";
import { paramsToListState, type DatasetDef } from "@/lib/list";

const MAX_ROWS = 50_000;

/** GET /api/v1/export/:dataset?format=csv|xlsx&q=&sort=&f.<filter>=&cols= */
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
  const table = await buildExportTable(db, def, state, { maxRows: MAX_ROWS, columns: columnsParam(request.nextUrl.searchParams) });
  if ("error" in table) return apiError(500, "server_error", table.error);

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `hyalotech-${def.exportName}-${stamp}.${format}`;
  return format === "csv"
    ? fileResponse(toCsv(table.headers, table.body), filename, "csv")
    : fileResponse(await toXlsx(def.exportName, table.headers, table.body), filename, "xlsx");
}
