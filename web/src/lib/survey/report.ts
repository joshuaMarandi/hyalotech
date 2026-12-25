import type { SupabaseClient } from "@supabase/supabase-js";
import { rangeFromParams } from "@/lib/date-range";
import type { ResponseAttachment } from "@/lib/sync/contract";
import { allQuestions, answerText, cellText, isAnswered, localized, parseDefinition, tableRows, type Answers, type Question, type SurveyDefinition } from "./logic";

/** Survey report: responses per survey, farmer, officer and period, with table answers and attachments. */
type Params = { get(name: string): string | null } | Record<string, string | string[] | undefined>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Enough for a season of field work; the page says when the cap was reached. */
export const REPORT_LIMIT = 2000;

function read(params: Params, name: string): string | null {
  if (typeof (params as { get?: unknown }).get === "function") return (params as { get(n: string): string | null }).get(name);
  const v = (params as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

export const SURVEY_REPORT_FILTERS = ["survey", "farmer", "officer", "status"] as const;

export function surveyReportArgs(params: Params) {
  const range = rangeFromParams(params, "this_year");
  const id = (k: string) => {
    const v = read(params, k);
    return v && UUID.test(v) ? v : null;
  };
  const status = read(params, "status");
  return {
    survey: id("survey"),
    farmer: id("farmer"),
    officer: id("officer"),
    status: status === "pending" || status === "valid" || status === "needs_correction" ? status : null,
    from: range.from,
    to: range.to,
  };
}
export type SurveyReportArgs = ReturnType<typeof surveyReportArgs>;

export type ReportResponse = {
  id: string;
  submitted_at: string;
  farmer_id: string | null;
  farmer_code: string | null;
  farmer_name: string | null;
  farm_code: string | null;
  region_name: string | null;
  submitted_by: string;
  officer: string;
  validation_status: string;
  version: number | null;
  answers: Answers;
  attachments: ResponseAttachment[];
  definition: SurveyDefinition;
};
export type CountLine = { key: string; label: string; count: number; attachments: number };
export type SurveyReport = {
  survey: { id: string; title: string; title_sw: string | null } | null;
  responses: ReportResponse[];
  /** Questions of every version used, newest version's order first */
  questions: Question[];
  totals: { responses: number; farmers: number; officers: number; attachments: number; valid: number; pending: number; needs_correction: number };
  byOfficer: CountLine[];
  byFarmer: CountLine[];
  byMonth: CountLine[];
  truncated: boolean;
};

function countBy(rows: ReportResponse[], key: (r: ReportResponse) => string, label: (r: ReportResponse) => string): CountLine[] {
  const map = new Map<string, CountLine>();
  for (const r of rows) {
    const k = key(r);
    const line = map.get(k) ?? { key: k, label: label(r), count: 0, attachments: 0 };
    line.count++;
    line.attachments += r.attachments.length;
    map.set(k, line);
  }
  return [...map.values()];
}

export async function loadSurveyReport(supabase: SupabaseClient, args: SurveyReportArgs, noFarmer: string): Promise<SurveyReport> {
  const empty: SurveyReport = {
    survey: null,
    responses: [],
    questions: [],
    totals: { responses: 0, farmers: 0, officers: 0, attachments: 0, valid: 0, pending: 0, needs_correction: 0 },
    byOfficer: [],
    byFarmer: [],
    byMonth: [],
    truncated: false,
  };
  if (!args.survey) return empty;
  const { data: survey, error: sError } = await supabase.from("surveys").select("id, title, title_sw").eq("id", args.survey).maybeSingle();
  if (sError) throw sError;
  if (!survey) return empty;

  let q = supabase
    .from("survey_responses_list")
    .select("id, version_id, submitted_at, farmer_id, farmer_code, farmer_name, farm_code, region_name, submitted_by, submitted_by_name, validation_status, version, answers, attachments")
    .eq("survey_id", args.survey)
    .is("deleted_at", null)
    .order("submitted_at")
    .limit(REPORT_LIMIT + 1);
  if (args.from) q = q.gte("submitted_at", `${args.from}T00:00:00`);
  if (args.to) q = q.lt("submitted_at", nextDay(args.to));
  if (args.farmer) q = q.eq("farmer_id", args.farmer);
  if (args.officer) q = q.eq("submitted_by", args.officer);
  if (args.status) q = q.eq("validation_status", args.status);
  const { data: rows, error } = await q;
  if (error) throw error;
  const truncated = rows.length > REPORT_LIMIT;
  const list = rows.slice(0, REPORT_LIMIT);

  const versionIds = [...new Set(list.map((r) => r.version_id as string))];
  const defs = new Map<string, { version: number; def: SurveyDefinition }>();
  if (versionIds.length) {
    const { data: versions, error: vError } = await supabase.from("survey_versions").select("id, version, definition").in("id", versionIds);
    if (vError) throw vError;
    for (const v of versions) defs.set(v.id as string, { version: v.version as number, def: parseDefinition(v.definition) });
  }

  const responses: ReportResponse[] = list.map((r) => ({
    id: r.id as string,
    submitted_at: r.submitted_at as string,
    farmer_id: (r.farmer_id as string | null) ?? null,
    farmer_code: (r.farmer_code as string | null) ?? null,
    farmer_name: (r.farmer_name as string | null) ?? null,
    farm_code: (r.farm_code as string | null) ?? null,
    region_name: (r.region_name as string | null) ?? null,
    submitted_by: r.submitted_by as string,
    officer: (r.submitted_by_name as string | null) ?? "-",
    validation_status: r.validation_status as string,
    version: (r.version as number | null) ?? null,
    answers: (r.answers ?? {}) as Answers,
    attachments: Array.isArray(r.attachments) ? (r.attachments as ResponseAttachment[]) : [],
    definition: defs.get(r.version_id as string)?.def ?? { sections: [] },
  }));

  const questions: Question[] = [];
  const seen = new Set<string>();
  for (const { def } of [...defs.values()].sort((a, b) => b.version - a.version)) {
    for (const question of allQuestions(def)) {
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push(question);
    }
  }

  return {
    survey: { id: survey.id as string, title: survey.title as string, title_sw: (survey.title_sw as string | null) ?? null },
    responses,
    questions,
    totals: {
      responses: responses.length,
      farmers: new Set(responses.map((r) => r.farmer_id).filter(Boolean)).size,
      officers: new Set(responses.map((r) => r.submitted_by)).size,
      attachments: responses.reduce((n, r) => n + r.attachments.length, 0),
      valid: responses.filter((r) => r.validation_status === "valid").length,
      pending: responses.filter((r) => r.validation_status === "pending").length,
      needs_correction: responses.filter((r) => r.validation_status === "needs_correction").length,
    },
    byOfficer: countBy(responses, (r) => r.submitted_by, (r) => r.officer).sort((a, b) => b.count - a.count),
    byFarmer: countBy(responses, (r) => r.farmer_id ?? "none", (r) => (r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}`.trim() : noFarmer)).sort((a, b) => b.count - a.count),
    byMonth: countBy(responses, (r) => r.submitted_at.slice(0, 7), (r) => r.submitted_at.slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    truncated,
  };
}

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

type T = (key: string, values?: Record<string, string | number>) => string;
export type ReportSection = { title: string; headers: string[]; rows: (string | number | null)[][]; numeric: number[] };

/** Tables shared by the Excel file and the printed report. */
export function surveyReportSections(report: SurveyReport, t: T, locale: string): ReportSection[] {
  const opts = { locale, yes: t("common.yes"), no: t("common.no") };
  const L = (en: string, sw?: string) => localized(en, sw, locale);
  const status = (s: string) => t(`responses.status.${s}`);
  const date = (iso: string) => iso.slice(0, 10);
  const plain = report.questions.filter((q) => q.type !== "table");
  const tables = report.questions.filter((q) => q.type === "table");
  const totals = report.totals;

  const sections: ReportSection[] = [
    {
      title: t("surveyReports.summary"),
      headers: [t("surveyReports.measure"), t("surveyReports.value")],
      rows: [
        [t("surveyReports.cards.responses"), totals.responses],
        [t("surveyReports.cards.farmers"), totals.farmers],
        [t("surveyReports.cards.officers"), totals.officers],
        [t("surveyReports.cards.attachments"), totals.attachments],
        [status("valid"), totals.valid],
        [status("pending"), totals.pending],
        [status("needs_correction"), totals.needs_correction],
      ],
      numeric: [1],
    },
    {
      title: t("surveyReports.byOfficer"),
      headers: [t("surveyReports.officer"), t("surveyReports.cards.responses"), t("surveyReports.cards.attachments")],
      rows: report.byOfficer.map((l) => [l.label, l.count, l.attachments]),
      numeric: [1, 2],
    },
    {
      title: t("surveyReports.byFarmer"),
      headers: [t("surveyReports.farmer"), t("surveyReports.cards.responses"), t("surveyReports.cards.attachments")],
      rows: report.byFarmer.map((l) => [l.label, l.count, l.attachments]),
      numeric: [1, 2],
    },
    {
      title: t("surveyReports.byMonth"),
      headers: [t("surveyReports.month"), t("surveyReports.cards.responses"), t("surveyReports.cards.attachments")],
      rows: report.byMonth.map((l) => [l.label, l.count, l.attachments]),
      numeric: [1, 2],
    },
    {
      title: t("surveyReports.responsesSheet"),
      headers: [
        t("surveyReports.date"),
        t("surveyReports.farmer"),
        t("surveyReports.farm"),
        t("surveyReports.region"),
        t("surveyReports.officer"),
        t("surveyReports.status"),
        t("surveyReports.cards.attachments"),
        ...plain.map((q) => L(q.label, q.label_sw)),
        ...tables.map((q) => `${L(q.label, q.label_sw)} (${t("surveyReports.rows")})`),
      ],
      rows: report.responses.map((r) => [
        date(r.submitted_at),
        r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}`.trim() : "-",
        r.farm_code ?? "-",
        r.region_name ?? "-",
        r.officer,
        status(r.validation_status),
        r.attachments.length,
        ...plain.map((q) => (isAnswered(r.answers[q.id]) ? answerText(q, r.answers[q.id], opts) : "")),
        ...tables.map((q) => tableRows(r.answers[q.id]).length),
      ]),
      numeric: [6, ...tables.map((_, i) => 7 + plain.length + i)],
    },
  ];

  for (const q of tables) {
    const cols = q.columns ?? [];
    sections.push({
      title: `${t("surveyReports.tablePrefix")} ${L(q.label, q.label_sw)}`,
      headers: [t("surveyReports.date"), t("surveyReports.farmer"), t("surveyReports.officer"), "#", ...cols.map((c) => L(c.label, c.label_sw))],
      rows: report.responses.flatMap((r) =>
        tableRows(r.answers[q.id]).map((row, i) => [
          date(r.submitted_at),
          r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}`.trim() : "-",
          r.officer,
          i + 1,
          ...cols.map((c) => {
            const v = row[c.id];
            return c.type === "number" && typeof v === "number" ? v : cellText(c, v, opts);
          }),
        ]),
      ),
      numeric: [3, ...cols.map((c, i) => (c.type === "number" ? 4 + i : -1)).filter((i) => i >= 0)],
    });
  }

  sections.push({
    title: t("surveyReports.attachmentsSheet"),
    headers: [t("surveyReports.date"), t("surveyReports.farmer"), t("surveyReports.officer"), t("surveyReports.fileName"), t("surveyReports.fileType")],
    rows: report.responses.flatMap((r) =>
      r.attachments.map((a) => [
        date(r.submitted_at),
        r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}`.trim() : "-",
        r.officer,
        a.name,
        a.mime ?? "",
      ]),
    ),
    numeric: [],
  });
  return sections;
}
