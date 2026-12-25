import type { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { fileResponse } from "@/lib/api/spreadsheet";
import { loadSoilReport } from "@/lib/soil/report-data";
import { roundUp } from "@/lib/soil/programme";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIMARY = "FF0C1D4E";

type Cell = string | number | null;

/** Neutralises spreadsheet formula injection in text cells. */
const safe = (v: Cell): Cell => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: Cell[][]) {
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r.map(safe));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PRIMARY } };
  headers.forEach((h, i) => {
    const longest = Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(60, Math.max(10, longest + 2));
  });
  return ws;
}

/** GET /api/v1/soil-reports/:id/xlsx: the soil report as an Excel workbook, one sheet per section. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/v1/soil-reports/[id]/xlsx">) {
  const { id } = await params;
  if (!UUID.test(id)) return apiError(404, "not_found", "Unknown report");
  const guard = await requireApiPermission(request, "soil_reports", "export");
  if (!guard.ok) return guard.response;

  const data = await loadSoilReport(guard.ctx.supabase, id);
  if (!data) return apiError(404, "not_found", "Unknown report");
  const t = await getTranslations();
  const sw = (await getLocale()) === "sw";
  const { report, sample, values, choices, plan } = data;
  const r2 = (n: number | null | undefined) => (n === null || n === undefined ? null : roundUp(n, 2));
  const nutrient = (k: string) => t(`recs.nutrients.${k as "n"}`);
  const stage = (s: string) => t(`soilReport.stages.${s as "planting"}`);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Hyalotech";
  wb.created = new Date();

  sheet(wb, t("soilReport.sections.header"), [t("soilReport.sections.header"), ""], [
    [t("soilReport.fields.code"), report.report_code],
    [t("soilReport.fields.status"), t(`soilReport.status.${report.status === "final" ? "final" : "draft"}`)],
    [t("soilReport.fields.sampleId"), sample.sample_code],
    [t("soilReport.fields.farmer"), sample.farmer_name],
    [t("soilReport.fields.fieldId"), report.field_id],
    [t("soilReport.fields.fieldName"), report.field_name],
    [t("soilReport.fields.country"), report.country],
    [t("soilReport.fields.block"), report.block],
    [t("soilReport.fields.section"), report.section],
    [t("soilReport.fields.acres"), report.acres],
    [t("soilReport.fields.previousCrop"), report.previous_crop],
    [t("soilReport.fields.compass"), report.compass],
    [t("soilReport.fields.irrigation"), report.irrigation ? t(`soil.options.${report.irrigation as "drip"}`) : null],
    [t("soilReport.fields.submittedBy"), report.submitted_by],
    [t("soilReport.fields.sampled"), sample.sampled_on],
    [t("soilReport.fields.received"), report.received_on],
    [t("soilReport.fields.reported"), report.reported_on],
    [t("soilReport.fields.programme"), data.programme?.name ?? null],
    [t("soilReport.fields.bulkDensity"), report.bulk_density],
    [t("soilReport.fields.soilVolume"), report.soil_volume],
    [t("soilReport.fields.summary"), report.snapshot_summary],
    [t("soilReport.sections.comments"), report.comments],
  ]);

  sheet(
    wb,
    t("soilReport.sections.results"),
    [t("soilReport.cols.nutrient"), t("soilReport.cols.unit"), t("soilReport.cols.ppm"), t("soilReport.cols.kgAcre"), t("soilReport.cols.interpretation")],
    values.map((v) => [
      sw ? v.name_sw : v.name_en,
      v.unit,
      v.kind === "text" ? v.text : r2(v.ppm),
      r2(v.kg_acre),
      v.ppm === null && v.text === null ? t("soil.rating.not_measured") : v.rating ? t(`soil.rating.${v.rating}`) : v.kind === "text" ? null : t("soil.rating.not_rated"),
    ]),
  );

  if (choices.length > 0) {
    const keys = Array.from(new Set(choices.flatMap((c) => Object.keys(c.requirements))));
    sheet(
      wb,
      t("soilReport.cols.guideline"),
      [t("soilReport.cols.nutrient"), ...choices.map((c, i) => `${t("soilReport.cols.choice", { n: i + 1 })}: ${sw ? c.crop_name_sw : c.crop_name_en}`)],
      [
        [t("soilReport.cols.yieldGoal"), ...choices.map((c) => c.yield_goal)],
        ...keys.map((k) => [k === "lime" || k === "manure" ? t(`soilReport.${k}`) : nutrient(k), ...choices.map((c) => r2(c.requirements[k as "n"]))]),
      ],
    );
  }

  if (plan) {
    sheet(
      wb,
      t("soilReport.sections.timeline"),
      [t("soilReport.cols.stage"), t("soilReport.cols.timing"), t("soilReport.cols.product"), t("soilReport.cols.rate"), t("soilReport.cols.totalKg"), t("soilReport.cols.bags"), t("soilReport.cols.howToApply")],
      plan.lines.map((l) => [stage(l.step.stage), l.step.timing, l.product?.name ?? null, l.rate, l.total_kg, l.bags, l.step.how_to_apply ?? null]),
    );
    sheet(
      wb,
      t("soilReport.sections.balance"),
      [t("soilReport.cols.nutrient"), t("soilReport.cols.requirement"), t("soilReport.cols.supplied"), t("soilReport.cols.balance"), t("soilReport.cols.status"), t("soilReport.cols.manureExtra")],
      plan.balance.map((b) => [nutrient(b.nutrient), r2(b.requirement), r2(b.supplied), r2(b.balance), t(`soilReport.${b.status}`), r2(b.extra)]),
    );
    sheet(
      wb,
      t("soilReport.sections.shopping"),
      [t("soilReport.cols.product"), t("soilReport.cols.stage"), t("soilReport.cols.totalKg"), t("soilReport.cols.bagSize"), t("soilReport.cols.bags")],
      plan.shopping.map((s) => [s.product.name, s.stages.map(stage).join(", "), r2(s.total_kg), s.bag_size, s.bags]),
    );
  }

  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return fileResponse(buffer, `hyalotech-${report.report_code}.xlsx`, "xlsx");
}
