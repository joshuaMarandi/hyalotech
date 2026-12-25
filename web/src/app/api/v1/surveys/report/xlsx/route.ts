import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { fileResponse } from "@/lib/api/spreadsheet";
import { sheet } from "@/lib/api/workbook";
import { loadSurveyReport, surveyReportArgs, surveyReportSections } from "@/lib/survey/report";

/** GET /api/v1/surveys/report/xlsx: the survey report for the page's filters; one sheet per table question. */
export async function GET(request: NextRequest) {
  const guard = await requireApiPermission(request, "survey_responses", "export");
  if (!guard.ok) return guard.response;
  const args = surveyReportArgs(request.nextUrl.searchParams);
  if (!args.survey) return apiError(400, "validation", "Choose a survey");
  const t = (await getTranslations()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const locale = await getLocale();
  let report;
  try {
    report = await loadSurveyReport(guard.ctx.supabase as unknown as SupabaseClient, args, t("surveyReports.noFarmer"));
  } catch {
    return apiError(500, "server_error", "Could not build the report");
  }
  if (!report.survey) return apiError(404, "not_found", "Survey not found");

  const wb = new ExcelJS.Workbook();
  wb.creator = "Hyalotech";
  wb.created = new Date();
  const used = new Set<string>();
  for (const [i, s] of surveyReportSections(report, t, locale).entries()) {
    // Sheet names must be unique and at most 31 characters.
    let name = s.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 28);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${s.title.slice(0, 25)} ${n}`;
    used.add(name.toLowerCase());
    const ws = sheet(wb, name, s.headers, s.rows);
    if (i === 0) {
      ws.addRow([]);
      ws.addRow([t("surveyReports.survey"), report.survey.title]);
      ws.addRow([t("surveyReports.period"), [args.from ?? "", args.to ?? ""].join(" - ")]);
    }
  }
  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return fileResponse(buffer, `hyalotech-survey-report-${args.from ?? "all"}.xlsx`, "xlsx");
}
