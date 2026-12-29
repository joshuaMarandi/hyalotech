"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import type { RecLine } from "@/lib/soil/recommend";
import { PROGRAMME_NUTRIENTS, type ProgrammeNutrient } from "@/lib/soil/programme";
import type { SoilReportData, Subsoil } from "@/lib/soil/report-data";
import { BandsBar, RatingBadge, useBandLabel } from "./soil-values";

const DEPTH_NUTRIENTS: ProgrammeNutrient[] = ["n", "p2o5", "k2o", "s", "b", "zn", "mg"];

/*
 * Colours of the client's soil report template (Soil_Test_Report_Template,
 * first sheet): brown section bars, sand table headers, cream parameter
 * cells and green crop-choice columns. Only the report uses them.
 */
const TPL = {
  bar: "bg-[#8B6B3E] text-white",
  head: "bg-[#DCC9A6] text-[#2b2214]",
  name: "bg-[#F7F1E4] text-[#2b2214]",
  crop: "bg-[#6FA13F] text-white",
  cropCell: "bg-[#D6EBBE] text-[#1f2a14]",
};

function Section({ title, children, className, tone = "bar" }: { title: string; children: React.ReactNode; className?: string; tone?: "bar" | "crop" }) {
  return (
    <Card className={cn("gap-0 overflow-hidden break-inside-avoid py-0 print:border print:shadow-none", className)}>
      <CardHeader className={cn("px-4 py-2", tone === "crop" ? TPL.crop : TPL.bar)}>
        <CardTitle className="text-sm font-semibold tracking-wide uppercase">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  );
}

function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn("border border-[#C9AF82] px-2 py-1.5 text-left text-xs font-bold", TPL.head, className)}>{children}</th>;
}
function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cn("border border-[#E8D9B5] px-2 py-1.5 align-top", className)}>{children}</td>;
}

function useReportHelpers() {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const n = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? "-" : format.number(v, { maximumFractionDigits: digits }));
  const date = (v: string | null | undefined) => (v ? format.dateTime(new Date(`${v.slice(0, 10)}T12:00:00`), { dateStyle: "medium" }) : "-");
  const name = (v: { name_en: string; name_sw: string }) => (locale === "sw" ? v.name_sw : v.name_en);
  const option = (v: string | null) => (v ? (t.has(`soil.options.${v}` as "soil.options.loam") ? t(`soil.options.${v}` as "soil.options.loam") : v) : "-");
  const nutrient = (k: string) => t(`recs.nutrients.${k as "n"}`);
  return { t, locale, n, date, name, option, nutrient };
}

function ReportTitle({ data, part }: { data: SoilReportData; part: "report" | "recommendations" }) {
  const { t } = useReportHelpers();
  const { report } = data;
  return (
    <div className="space-y-3 border-b-2 border-[#8B6B3E] pb-3">
      <div className="flex flex-wrap items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, also used when printing */}
        <img src="/brand/logo.png" alt="" className="size-14 rounded-md border bg-white object-contain p-1" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-semibold text-[#8B6B3E]">{t("common.company")}</div>
          <div className="text-muted-foreground">{t("common.companyAddress")}</div>
          <div className="text-muted-foreground">www.hyalotech.hyalosustainers.com</div>
        </div>
        <div className="flex basis-full items-center gap-2 sm:ml-auto sm:block sm:basis-auto sm:text-right">
          <div className="font-mono text-sm whitespace-nowrap">{report.report_code}</div>
          <StatusBadge tone={report.status === "final" ? "success" : "warning"}>{t(`soilReport.status.${report.status as "draft"}`)}</StatusBadge>
        </div>
      </div>
      <h2 className="text-center text-xl font-bold tracking-wide text-[#8B6B3E] uppercase">{part === "report" ? t("soilReport.title") : t("soilReport.recommendationsTitle")}</h2>
    </div>
  );
}

/** The soil test report (test results and their interpretation), styled like the client's template. */
export function SoilReportView({ data }: { data: SoilReportData }) {
  const { t, n, date, name, option, nutrient } = useReportHelpers();
  const bandLabel = useBandLabel();
  const { report, sample, values, plan } = data;
  const choices = data.choices;
  const byCode = new Map(values.map((v) => [v.code, v]));
  const measuredRows = values.filter((v) => v.kind === "numeric" && (v.group === "nutrient" || v.group === "property"));
  const subsoil = (report.subsoil ?? {}) as Subsoil;

  const header: [string, React.ReactNode][] = [
    [t("soilReport.fields.fieldId"), report.field_id],
    [t("soilReport.fields.sampleId"), <span key="s" className="font-mono">{sample.sample_code}</span>],
    [t("soilReport.fields.fieldName"), report.field_name],
    [t("soilReport.fields.country"), report.country],
    [t("soilReport.fields.block"), report.block],
    [t("soilReport.fields.section"), report.section],
    [t("soilReport.fields.acres"), n(report.acres)],
    [t("soilReport.fields.previousCrop"), report.previous_crop],
    [t("soilReport.fields.compass"), report.compass],
    [t("soilReport.fields.irrigation"), option(report.irrigation)],
    [t("soilReport.fields.submittedBy"), report.submitted_by],
    [t("soilReport.fields.farmer"), `${sample.farmer_name ?? ""} (${sample.farmer_code ?? ""})`],
    [t("soilReport.fields.lab"), sample.lab_name],
    [t("soilReport.fields.sampled"), date(sample.sampled_on)],
    [t("soilReport.fields.received"), date(report.received_on)],
    [t("soilReport.fields.reported"), date(report.reported_on)],
  ];

  return (
    <div className="space-y-6">
      <ReportTitle data={data} part="report" />

      {/* 1. Header */}
      <Section title={t("soilReport.sections.header")}>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {header.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[9rem_1fr] gap-2">
              <dt className="font-semibold text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">{value || "-"}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 inline-grid grid-cols-[auto_auto] gap-x-4 gap-y-1 rounded-md border border-[#DCC9A6] p-2 text-xs">
          <span className="col-span-2 font-bold text-[#8B6B3E] uppercase">{t("soilReport.conversion")}</span>
          <span className="text-muted-foreground">{t("soilReport.soilVolume")}</span>
          <span className="tabular-nums">{n(Number(report.soil_volume))}</span>
          <span className="text-muted-foreground">{t("soilReport.bulkDensity")}</span>
          <span className="tabular-nums">{n(Number(report.bulk_density))}</span>
          <span className="text-muted-foreground">{t("soilReport.kgPerPpm")}</span>
          <span className="tabular-nums">{n((Number(report.soil_volume) * Number(report.bulk_density)) / 1000, 3)}</span>
        </div>
      </Section>

      {/* 2. Results with a graph for each parameter */}
      <Section title={t("soilReport.sections.results")}>
        <div className="grid gap-4 lg:grid-cols-[1fr_15rem]">
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[44rem] border-collapse text-sm">
              <thead>
                <tr>
                  <Th>{t("soilReport.cols.nutrient")}</Th>
                  <Th className="text-right">{t("soilReport.cols.ppm")}</Th>
                  <Th className="text-right">{t("soilReport.cols.kgAcre")}</Th>
                  <Th className="w-[34%]">{t("soilReport.cols.level")}</Th>
                  <Th>{t("soilReport.cols.interpretation")}</Th>
                </tr>
              </thead>
              <tbody>
                {measuredRows.map((v) => (
                  <tr key={v.code}>
                    <Td className={cn("font-semibold", TPL.name)}>
                      {name(v)}
                      {v.unit && v.unit !== "ppm" ? <span className="font-normal text-[#6b5a3e]"> ({v.unit})</span> : null}
                    </Td>
                    <Td className="text-right tabular-nums">{v.ppm === null ? <span className="text-muted-foreground">{t("soil.values.notMeasured")}</span> : n(v.ppm, 3)}</Td>
                    <Td className="text-right tabular-nums">{n(v.kg_acre)}</Td>
                    <Td>
                      {v.classified ? (
                        <BandsBar bands={v.classified.bands} bandIndex={v.classified.band_index} position={v.classified.position} label={name(v)} palette="report" />
                      ) : v.ppm !== null ? (
                        <span className="text-xs text-muted-foreground">{t("soil.reference.noReference")}</span>
                      ) : null}
                    </Td>
                    <Td>
                      {v.classified ? (
                        <div className="space-y-0.5">
                          {v.classified.band.level ? <RatingBadge rating={v.classified.band.level} /> : <span className="font-medium">{bandLabel(v.classified.band)}</span>}
                          {v.classified.unit !== v.unit || v.derived ? (
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              {n(v.classified.value, 3)} {v.classified.unit}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">{t("soilReport.referenceNote")}</p>
          </div>
          <dl className={cn("h-fit space-y-2 rounded-lg border border-[#DCC9A6] p-3 text-sm", TPL.name)}>
            {(["soil_texture", "soil_colour", "slope", "irrigation"] as const).map((code) => {
              const v = byCode.get(code);
              if (!v) return null;
              return (
                <div key={code}>
                  <dt className="text-xs font-semibold text-[#6b5a3e]">{name(v)}</dt>
                  <dd>{v.text ? option(v.text) : <span className="text-muted-foreground">{t("soil.values.notMeasured")}</span>}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </Section>

      {/* 3. Requirement levels by depth */}
      <Section title={t("soilReport.sections.depth")}>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr>
                <Th>{t("soilReport.cols.depth")}</Th>
                <Th className="text-right">{t("soilReport.cols.ph")}</Th>
                <Th className="text-right">{t("soilReport.cols.moisture")}</Th>
                <Th className="text-right">{t("soilReport.cols.cec")}</Th>
                {DEPTH_NUTRIENTS.map((k) => (
                  <Th key={k} className="text-right">
                    {nutrient(k)}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <Td>0-6&quot;</Td>
                <Td className="text-right tabular-nums">{n(byCode.get("ph_h2o")?.ppm)}</Td>
                <Td className="text-right tabular-nums">{n(byCode.get("moisture")?.ppm)}</Td>
                <Td className="text-right tabular-nums">{n(byCode.get("cec")?.ppm)}</Td>
                {DEPTH_NUTRIENTS.map((k) => (
                  <Td key={k} className="text-right tabular-nums">
                    {n(choices[0]?.requirements[k] ?? (plan ? Math.max(0, plan.requirements[k]) : null))}
                  </Td>
                ))}
              </tr>
              <tr>
                <Td>6-24&quot;</Td>
                <Td className="text-right tabular-nums">{n(subsoil.ph)}</Td>
                <Td className="text-right tabular-nums">{n(subsoil.moisture)}</Td>
                <Td className="text-right tabular-nums">{n(subsoil.cec)}</Td>
                {DEPTH_NUTRIENTS.map((k) => (
                  <Td key={k} className="text-right text-muted-foreground">
                    -
                  </Td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      {/* 4. Comments */}
      <Section title={t("soilReport.sections.comments")}>
        {report.comments ? <p className="text-sm whitespace-pre-line">{report.comments}</p> : <p className="text-sm text-muted-foreground">{t("soilReport.noComments")}</p>}
      </Section>

    </div>
  );
}

type Tr = (key: string, values?: Record<string, string>) => string;
function actionText(t: Tr, l: RecLine, n: (v: number | null | undefined, d?: number) => string) {
  switch (l.action) {
    case "apply":
      return t("soilReport.recs.apply", { from: n(l.apply_min, 1), to: n(l.apply_max, 1), unit: l.unit });
    case "raise":
      return t("soilReport.recs.raise", { min: n(l.min, 2), unit: l.unit });
    case "lower":
      return t("soilReport.recs.lower", { max: n(l.max, 2), unit: l.unit });
    case "ok":
      return t("soilReport.recs.ok");
    case "not_measured":
      return t("soilReport.recs.notMeasured");
    case "no_range":
      return t("soilReport.recs.noRange");
    default:
      return t("soilReport.recs.unitMismatch");
  }
}

const actionTone: Record<RecLine["action"], "success" | "warning" | "danger" | "neutral" | "info"> = {
  apply: "warning",
  raise: "warning",
  lower: "info",
  ok: "success",
  not_measured: "neutral",
  no_range: "neutral",
  unit_mismatch: "neutral",
};

/** Recommendations, kept apart from the report: worked out from the classified results, the crop requirements and the crop programme. */
export function SoilRecommendationsView({ data }: { data: SoilReportData }) {
  const { t, locale, n, nutrient } = useReportHelpers();
  const { report, values, choices, plan, recommendations } = data;
  const byCode = new Map(values.map((v) => [v.code, v]));
  const name = (v: { name_en: string; name_sw: string }) => (locale === "sw" ? v.name_sw : v.name_en);
  const option = (v: string | null) => (v ? (t.has(`soil.options.${v}` as "soil.options.loam") ? t(`soil.options.${v}` as "soil.options.loam") : v) : "-");
  const first = choices[0];
  const methodFor = (k: ProgrammeNutrient) =>
    [...new Set((plan?.lines ?? []).filter((l) => l.product && l.step.in_balance && (l.product.composition[k] ?? 0) > 0 && (l.rate ?? 0) > 0).map((l) => l.product!.name))].join(", ");
  const crop = data.rating_crop ? (locale === "sw" ? data.rating_crop.name_sw : data.rating_crop.name_en) : null;
  const paramName = (code: string, fallback: string) => {
    const v = byCode.get(code);
    return v ? name(v) : fallback;
  };

  return (
    <div className="space-y-6">
      <ReportTitle data={data} part="recommendations" />

      <Section title={t("soilReport.sections.requirements")} tone="crop">
        {crop ? <p className="mb-3 text-sm text-muted-foreground">{t("soilReport.recs.forCrop", { crop })}</p> : null}
        {recommendations.length ? (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[44rem] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-left text-xs font-bold", TPL.cropCell)}>{t("reqs.fields.parameter")}</th>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-left text-xs font-bold", TPL.cropCell)}>{t("reqs.fields.unit")}</th>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-right text-xs font-bold", TPL.cropCell)}>{t("reqs.fields.min")}</th>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-right text-xs font-bold", TPL.cropCell)}>{t("reqs.fields.max")}</th>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-right text-xs font-bold", TPL.cropCell)}>{t("soilReport.recs.inSoil")}</th>
                  <th className={cn("border border-[#B9D79A] px-2 py-1.5 text-left text-xs font-bold", TPL.cropCell)}>{t("soilReport.recs.recommendation")}</th>
                </tr>
              </thead>
              <tbody>
                {recommendations.map((l) => (
                  <tr key={l.parameter_code}>
                    <Td className="font-semibold">{paramName(l.parameter_code, l.name)}</Td>
                    <Td>{l.unit}</Td>
                    <Td className="text-right tabular-nums">{n(l.min)}</Td>
                    <Td className="text-right tabular-nums">{n(l.max)}</Td>
                    <Td className="text-right tabular-nums">{n(l.measured)}</Td>
                    <Td>
                      <StatusBadge tone={actionTone[l.action]}>{actionText(t as unknown as Tr, l, n)}</StatusBadge>
                      {l.notes ? <div className="mt-1 text-xs text-muted-foreground">{l.notes}</div> : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">{t("soilReport.recs.howWorkedOut")}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("soilReport.recs.noRequirements")}</p>
        )}
        {choices.length ? (
          <div className="mt-6 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr>
                  <Th>{t("soilReport.cols.guideline")}</Th>
                  {choices.map((c, i) => (
                    <Th key={i} className="text-right">
                      {t("soilReport.cols.choice", { n: i + 1 })}: {locale === "sw" ? c.crop_name_sw : c.crop_name_en}
                      <div className="font-normal text-muted-foreground">
                        {t("soilReport.cols.yieldGoal")}: {c.yield_goal !== null ? `${n(c.yield_goal)} t/acre` : "-"}
                      </div>
                      {c.target && (c.target.yield_target !== null || c.target.duration_min_days !== null || c.target.duration_max_days !== null) ? (
                        <div className="font-normal text-muted-foreground">
                          {[
                            c.target.yield_target !== null ? t("reqs.targets.targetYield", { n: n(c.target.yield_target), unit: t(`reqs.targets.units.${c.target.yield_unit as "kg"}`) }) : null,
                            c.target.duration_min_days !== null || c.target.duration_max_days !== null
                              ? t("reqs.targets.days", { range: [c.target.duration_min_days, c.target.duration_max_days].filter((x) => x !== null).join("-") })
                              : null,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </div>
                      ) : null}
                    </Th>
                  ))}
                  {first ? <Th>{t("soilReport.cols.application")}</Th> : null}
                </tr>
              </thead>
              <tbody>
                {[...PROGRAMME_NUTRIENTS, "lime", "manure"].map((k) => {
                  if (!choices.some((c) => c.requirements[k as ProgrammeNutrient] !== undefined)) return null;
                  return (
                    <tr key={k}>
                      <Td className="font-medium">{k === "lime" || k === "manure" ? t(`soilReport.${k}`) : nutrient(k)}</Td>
                      {choices.map((c, i) => (
                        <Td key={i} className="text-right tabular-nums">
                          {n(c.requirements[k as ProgrammeNutrient])}
                        </Td>
                      ))}
                      <Td className="text-muted-foreground">{(k === "lime" || k === "manure" ? null : methodFor(k as ProgrammeNutrient)) || "-"}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {choices.some((c) => !c.programme_name) ? <p className="mt-2 text-xs text-muted-foreground">{t("soilReport.noProgrammeForChoice")}</p> : null}
          </div>
        ) : null}
      </Section>

      {/* 5. Agronomic Report Guidance */}
      {plan ? (
        <>
          {plan.unconfirmed.length ? (
            <p className="rounded-lg bg-warning-bg p-3 text-sm text-warning">
              {t("soilReport.unconfirmed", { products: plan.unconfirmed.map((p) => p.name).join(", ") })}
            </p>
          ) : null}

          <Section title={t("soilReport.sections.snapshot")}>
            <div className="grid gap-4 lg:grid-cols-2">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <Th>{t("soilReport.cols.nutrient")}</Th>
                    <Th className="text-right">{t("soilReport.cols.ppm")}</Th>
                    <Th className="text-right">{t("soilReport.cols.kgAcre")}</Th>
                    <Th>{t("soilReport.cols.level")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {(["total_nitrogen", "total_phosphorus", "total_potassium"] as const).map((code) => {
                    const v = byCode.get(code);
                    if (!v) return null;
                    return (
                      <tr key={code}>
                        <Td className="font-medium">{name(v)}</Td>
                        <Td className="text-right tabular-nums">{n(v.ppm, 3)}</Td>
                        <Td className="text-right tabular-nums">{n(v.kg_acre)}</Td>
                        <Td>{v.rating && v.ppm !== null ? <RatingBadge rating={v.rating} /> : "-"}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="space-y-2 text-sm">
                <p className="text-muted-foreground">
                  {[
                    `${t("soilReport.cols.ph")}: ${n(byCode.get("ph_h2o")?.ppm)}`,
                    `${t("soilReport.cols.moisture")}: ${n(byCode.get("moisture")?.ppm)}`,
                    `${t("soilReport.fields.texture")}: ${option(byCode.get("soil_texture")?.text ?? null)}`,
                  ].join(" | ")}
                </p>
                {report.snapshot_summary ? <p className="whitespace-pre-line">{report.snapshot_summary}</p> : <p className="text-muted-foreground">{t("soilReport.noSummary")}</p>}
              </div>
            </div>
          </Section>

          <Section title={t("soilReport.sections.timeline")}>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[64rem] text-sm print:min-w-0 print:text-[9px]">
                <thead>
                  <tr>
                    <Th>{t("soilReport.cols.stage")}</Th>
                    <Th>{t("soilReport.cols.timing")}</Th>
                    <Th>{t("soilReport.cols.product")}</Th>
                    <Th className="text-right">{t("soilReport.cols.rate")}</Th>
                    {PROGRAMME_NUTRIENTS.map((k) => (
                      <Th key={k} className="text-right">
                        {nutrient(k)}
                      </Th>
                    ))}
                    <Th className="text-right">{t("soilReport.cols.totalKg")}</Th>
                    <Th className="text-right">{t("soilReport.cols.bags")}</Th>
                    <Th>{t("soilReport.cols.howToApply")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {plan.lines.map((l) => (
                    <tr key={l.step.id}>
                      <Td className="font-medium whitespace-nowrap">{t(`soilReport.stages.${l.step.stage as "planting"}`)}</Td>
                      <Td className="text-muted-foreground">{l.step.timing}</Td>
                      <Td>
                        {l.product?.name ?? (l.step.stage === "scouting" ? t("soilReport.registeredPesticide") : "-")}
                        {l.missing_composition ? <div className="text-xs text-danger">{t("soilReport.missingComposition")}</div> : null}
                      </Td>
                      <Td className="text-right tabular-nums">{n(l.rate, 1)}</Td>
                      {PROGRAMME_NUTRIENTS.map((k) => (
                        <Td key={k} className="text-right tabular-nums text-muted-foreground">
                          {l.contribution[k] ? n(l.contribution[k]) : ""}
                        </Td>
                      ))}
                      <Td className="text-right tabular-nums">{n(l.total_kg, 0)}</Td>
                      <Td className="text-right tabular-nums">{n(l.bags, 0)}</Td>
                      <Td className="min-w-64 text-xs text-muted-foreground">{l.step.how_to_apply}</Td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <Td>{t("soilReport.total")}</Td>
                    <Td />
                    <Td />
                    <Td />
                    {PROGRAMME_NUTRIENTS.map((k) => (
                      <Td key={k} className="text-right tabular-nums">
                        {n(plan.totals[k])}
                      </Td>
                    ))}
                    <Td />
                    <Td />
                    <Td />
                  </tr>
                </tbody>
              </table>
            </div>
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title={t("soilReport.sections.balance")}>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <Th>{t("soilReport.cols.nutrient")}</Th>
                    <Th className="text-right">{t("soilReport.cols.requirement")}</Th>
                    <Th className="text-right">{t("soilReport.cols.supplied")}</Th>
                    <Th className="text-right">{t("soilReport.cols.balance")}</Th>
                    <Th>{t("soilReport.cols.status")}</Th>
                    <Th className="text-right">{t("soilReport.cols.manureExtra")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {plan.balance.map((b) => (
                    <tr key={b.nutrient}>
                      <Td className="font-medium">{nutrient(b.nutrient)}</Td>
                      <Td className="text-right tabular-nums">{n(b.requirement)}</Td>
                      <Td className="text-right tabular-nums">{n(b.supplied)}</Td>
                      <Td className="text-right tabular-nums">{n(b.balance)}</Td>
                      <Td>
                        <StatusBadge tone={b.status === "met" ? "success" : "danger"}>{t(`soilReport.${b.status}`)}</StatusBadge>
                      </Td>
                      <Td className="text-right tabular-nums text-muted-foreground">{b.extra ? n(b.extra) : "-"}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted-foreground">{t("soilReport.balanceNote")}</p>
            </Section>

            <Section title={t("soilReport.sections.shopping")}>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <Th>{t("soilReport.cols.product")}</Th>
                    <Th className="text-right">{t("soilReport.cols.totalKg")}</Th>
                    <Th className="text-right">{t("soilReport.cols.bagSize")}</Th>
                    <Th className="text-right">{t("soilReport.cols.bags")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {plan.shopping.map((s) => {
                    const offers = data.dealerProducts.filter((d) => d.product_id === s.product.id);
                    return (
                      <tr key={s.product.id}>
                        <Td>
                          <div className="font-medium">{s.product.name}</div>
                          {offers.length ? (
                            <Link href={`/marketplace/products?q=${encodeURIComponent(offers[0].name)}`} className="text-xs text-brand-accent hover:underline print:hidden">
                              {t("soilReport.order", { count: offers.length })}
                            </Link>
                          ) : null}
                        </Td>
                        <Td className="text-right tabular-nums">{n(s.total_kg, 0)}</Td>
                        <Td className="text-right tabular-nums">{s.bag_size ? `${n(s.bag_size)} kg` : "-"}</Td>
                        <Td className="text-right tabular-nums">{n(s.bags, 0)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted-foreground">{t("soilReport.shoppingNote", { acres: n(report.acres ?? 1) })}</p>
            </Section>
          </div>

          <Section title={t("soilReport.sections.protection")}>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {plan.lines
                .filter((l) => l.step.stage === "scouting")
                .map((l) => (
                  <li key={l.step.id}>
                    <span className="font-medium">{l.step.timing}</span>
                    {l.step.how_to_apply ? `: ${l.step.how_to_apply}` : null}
                  </li>
                ))}
              <li>{t("soilReport.protectionLabel")}</li>
              <li>{t("soilReport.protectionRules")}</li>
            </ul>
          </Section>
        </>
      ) : (
        <p className="rounded-lg bg-info-bg p-3 text-sm text-info">{t("soilReport.noProgramme")}</p>
      )}
    </div>
  );
}
