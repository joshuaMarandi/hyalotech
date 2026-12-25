import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { fileResponse } from "@/lib/api/spreadsheet";
import { sheet } from "@/lib/api/workbook";
import { loadPnl, pnlArgs } from "@/lib/finance/pnl";
import { pnlSections } from "@/lib/finance/pnl-export";

/** GET /api/v1/finance/pnl/xlsx: profit and loss for the page's range and filters, one sheet per table. */
export async function GET(request: NextRequest) {
  const guard = await requireApiPermission(request, "finance", "export");
  if (!guard.ok) return guard.response;
  const args = pnlArgs(request.nextUrl.searchParams);
  let report;
  try {
    report = await loadPnl(guard.ctx.supabase as unknown as SupabaseClient, args);
  } catch {
    return apiError(500, "server_error", "Could not build the report");
  }
  const t = (await getTranslations()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const sw = (await getLocale()) === "sw";

  const wb = new ExcelJS.Workbook();
  wb.creator = "Hyalotech";
  wb.created = new Date();
  const period = [args.p_from ?? "", args.p_to ?? ""].join(" - ").trim();
  for (const [i, s] of pnlSections(report, t, sw).entries()) {
    const ws = sheet(wb, s.title, s.headers, s.rows);
    for (const c of s.numeric) ws.getColumn(c + 1).numFmt = "#,##0";
    if (i === 0) ws.addRow([t("finance.pnl.period"), period === "-" ? t("finance.pnl.allDates") : period]);
  }
  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return fileResponse(buffer, `hyalotech-profit-loss-${args.p_from ?? "all"}.xlsx`, "xlsx");
}
