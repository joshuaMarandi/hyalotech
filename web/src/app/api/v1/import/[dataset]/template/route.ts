import type { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { fileResponse } from "@/lib/api/spreadsheet";
import { importDefs, type ImportDataset } from "@/lib/import";

/** GET /api/v1/import/:dataset/template: Excel template with instructions and lookups. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/v1/import/[dataset]/template">) {
  const { dataset } = await params;
  if (!(dataset in importDefs)) return apiError(404, "not_found", "Unknown dataset");
  const def = importDefs[dataset as ImportDataset];
  const guard = await requireApiPermission(request, def.module, "create");
  if (!guard.ok) return guard.response;
  const t = await getTranslations("import");

  const wb = new ExcelJS.Workbook();
  wb.creator = "Hyalotech";
  const header = (ws: ExcelJS.Worksheet) => {
    const row = ws.getRow(1);
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C1D4E" } };
    ws.columns.forEach((c) => (c.width = 22));
  };

  const data = wb.addWorksheet(def.sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  data.addRow(def.columns.map((c) => c.key));
  data.addRow(def.columns.map((c) => c.example));
  header(data);

  const help = wb.addWorksheet(t("template.instructions"));
  help.addRow([t("template.column"), t("template.required"), t("template.description"), t("template.example")]);
  for (const c of def.columns) {
    help.addRow([c.key, c.required ? t("template.yes") : t("template.no"), t(`hints.${c.hintKey}` as never), c.example]);
  }
  help.addRow([]);
  help.addRow([t("template.note")]);
  header(help);
  help.getColumn(3).width = 70;

  for (const sheet of (await def.templateSheets?.(guard.ctx.supabase)) ?? []) {
    const ws = wb.addWorksheet(sheet.name);
    ws.addRow(sheet.headers);
    sheet.rows.forEach((r) => ws.addRow(r));
    header(ws);
  }

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return fileResponse(buf, `hyalotech-${dataset}-import-template.xlsx`, "xlsx");
}
