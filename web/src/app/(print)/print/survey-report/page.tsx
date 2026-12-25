import type { Metadata } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Letterhead, PrintFooter } from "@/components/shared/letterhead";
import { PrintButton } from "@/components/reports/print-button";
import { requirePermission } from "@/lib/auth";
import { answerText, cellText, isAnswered, isVisible, localized, tableRows } from "@/lib/survey/logic";
import { loadSurveyReport, surveyReportArgs, surveyReportSections } from "@/lib/survey/report";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Survey report" };

/** Printable survey report: summary tables, then every response with its answers, table answers and attachments. */
export default async function Page({ searchParams }: PageProps<"/print/survey-report">) {
  await requirePermission("survey_responses", "export");
  const args = surveyReportArgs(await searchParams);
  const t = (await getTranslations()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const locale = await getLocale();
  const format = await getFormatter();
  let report;
  try {
    report = await loadSurveyReport((await createClient()) as unknown as SupabaseClient, args, t("surveyReports.noFarmer"));
  } catch {
    return <p className="mx-auto mt-10 max-w-3xl p-6 text-sm text-muted-foreground">{t("surveyReports.loadError")}</p>;
  }
  if (!report.survey) return <p className="mx-auto mt-10 max-w-3xl p-6 text-sm text-muted-foreground">{t("surveyReports.pickSurvey")}</p>;
  const opts = { locale, yes: t("common.yes"), no: t("common.no") };
  const L = (en: string, sw?: string | null) => localized(en, sw ?? undefined, locale);
  const day = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00`), { dateStyle: "medium" }) : "");
  const period = args.from || args.to ? `${day(args.from)} - ${day(args.to)}` : t("finance.pnl.allDates");
  const summary = surveyReportSections(report, t, locale).slice(0, 4);

  return (
    <div className="mx-auto max-w-5xl p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <Letterhead
        title={`${t("surveyReports.title")}: ${L(report.survey.title, report.survey.title_sw)}`}
        meta={
          <p>
            {t("surveyReports.period")}: {period}
          </p>
        }
      />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-6">
          {summary.map((s) => (
            <section key={s.title} className="break-inside-avoid">
              <h2 className="mb-2 text-sm font-semibold text-primary">{s.title}</h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-muted/50">
                    {s.headers.map((h, i) => (
                      <th key={h} className={`px-2 py-1.5 font-medium ${s.numeric.includes(i) ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r, ri) => (
                    <tr key={ri} className="border-b last:border-0">
                      {r.map((v, i) => (
                        <td key={i} className={`px-2 py-1 ${s.numeric.includes(i) ? "text-right tabular-nums" : ""}`}>
                          {v ?? "-"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>

        <h2 className="text-base font-semibold text-primary">{t("surveyReports.responsesSheet")}</h2>
        {report.responses.map((r, n) => (
          <section key={r.id} className="break-inside-avoid rounded-md border p-3 text-xs">
            <p className="mb-2 font-semibold">
              {n + 1}. {format.dateTime(new Date(r.submitted_at), { dateStyle: "medium", timeStyle: "short" })} -{" "}
              {r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}` : t("surveyReports.noFarmer")} - {r.officer} - {t(`responses.status.${r.validation_status}`)}
            </p>
            <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1">
              {r.definition.sections.flatMap((sec) =>
                sec.questions
                  .filter((q) => isVisible(r.definition, q, r.answers) && isAnswered(r.answers[q.id]))
                  .map((q) =>
                    q.type === "table" ? (
                      <div key={q.id} className="col-span-2 py-1">
                        <dt className="mb-1 text-muted-foreground">{L(q.label, q.label_sw)}</dt>
                        <dd>
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="border-b bg-muted/50">
                                <th className="px-1.5 py-1 text-left font-medium">#</th>
                                {(q.columns ?? []).map((c) => (
                                  <th key={c.id} className="px-1.5 py-1 text-left font-medium">
                                    {L(c.label, c.label_sw)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {tableRows(r.answers[q.id]).map((row, i) => (
                                <tr key={i} className="border-b last:border-0">
                                  <td className="px-1.5 py-0.5">{i + 1}</td>
                                  {(q.columns ?? []).map((c) => (
                                    <td key={c.id} className="px-1.5 py-0.5">
                                      {cellText(c, row[c.id], opts) || "-"}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </dd>
                      </div>
                    ) : (
                      <div key={q.id} className="contents">
                        <dt className="text-muted-foreground">{L(q.label, q.label_sw)}</dt>
                        <dd>{q.type === "photo" || q.type === "signature" ? t("surveyReports.mediaOnFile") : answerText(q, r.answers[q.id], opts)}</dd>
                      </div>
                    ),
                  ),
              )}
            </dl>
            {r.attachments.length ? (
              <p className="mt-2 text-muted-foreground">
                {t("surveyReports.cards.attachments")}: {r.attachments.map((a) => a.name).join(", ")}
              </p>
            ) : null}
          </section>
        ))}
      </div>
      <PrintFooter />
    </div>
  );
}
