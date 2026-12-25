"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import { LEVELS, levelIndex } from "@/lib/soil/rating";
import { PROGRAMME_NUTRIENTS, type ProgrammeNutrient } from "@/lib/soil/programme";
import type { SoilReportData, Subsoil } from "@/lib/soil/report-data";
import { RatingBadge } from "./soil-values";

const levelCell = ["bg-danger/70", "bg-warning/70", "bg-success/70", "bg-info/60", "bg-info"];
const DEPTH_NUTRIENTS: ProgrammeNutrient[] = ["n", "p2o5", "k2o", "s", "b", "zn", "mg"];

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("gap-3 break-inside-avoid print:border-0 print:shadow-none", className)}>
      <CardHeader className="print:px-0">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="print:px-0">{children}</CardContent>
    </Card>
  );
}

function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn("border-b bg-muted px-2 py-1.5 text-left text-xs font-semibold", className)}>{children}</th>;
}
function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cn("border-b px-2 py-1.5 align-top", className)}>{children}</td>;
}

/** The soil test report: the first sheet of the client's workbook, with five levels. */
export function SoilReportView({ data }: { data: SoilReportData }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const { report, sample, values, choices, plan } = data;
  const n = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? "-" : format.number(v, { maximumFractionDigits: digits }));
  const date = (v: string | null | undefined) => (v ? format.dateTime(new Date(`${v.slice(0, 10)}T12:00:00`), { dateStyle: "medium" }) : "-");
  const name = (v: { name_en: string; name_sw: string }) => (locale === "sw" ? v.name_sw : v.name_en);
  const option = (v: string | null) => (v ? (t.has(`soil.options.${v}` as "soil.options.loam") ? t(`soil.options.${v}` as "soil.options.loam") : v) : "-");
  const nutrient = (k: string) => t(`recs.nutrients.${k as "n"}`);
  const byCode = new Map(values.map((v) => [v.code, v]));
  const nutrientsRows = values.filter((v) => v.group === "nutrient");
  const subsoil = (report.subsoil ?? {}) as Subsoil;
  const first = choices[0];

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
    [t("soilReport.fields.sampled"), date(sample.sampled_on)],
    [t("soilReport.fields.received"), date(report.received_on)],
    [t("soilReport.fields.reported"), date(report.reported_on)],
  ];

  const methodFor = (k: ProgrammeNutrient) =>
    [...new Set((plan?.lines ?? []).filter((l) => l.product && l.step.in_balance && (l.product.composition[k] ?? 0) > 0 && (l.rate ?? 0) > 0).map((l) => l.product!.name))].join(", ");

  return (
    <div className="space-y-6">
      {/* 1. Header */}
      <Section title={t("soilReport.sections.header")}>
        <div className="mb-4 flex flex-wrap items-start gap-4 border-b pb-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, also used when printing */}
          <img src="/brand/logo.png" alt="" className="size-12 rounded-md border bg-white object-contain p-1" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">{t("common.company")}</div>
            <div className="text-muted-foreground">{t("common.companyAddress")}</div>
            <div className="text-muted-foreground">hyalotech.hyalosustainers.com</div>
          </div>
          <div className="flex basis-full items-center gap-2 sm:ml-auto sm:block sm:basis-auto sm:text-right">
            <div className="font-mono text-sm whitespace-nowrap">{report.report_code}</div>
            <StatusBadge tone={report.status === "final" ? "success" : "warning"}>{t(`soilReport.status.${report.status as "draft"}`)}</StatusBadge>
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {header.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[9rem_1fr] gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">{value || "-"}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* 2. Results */}
      <Section title={t("soilReport.sections.results")}>
        <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr>
                  <Th>{t("soilReport.cols.nutrient")}</Th>
                  <Th className="text-right">{t("soilReport.cols.ppm")}</Th>
                  <Th className="text-right">{t("soilReport.cols.kgAcre")}</Th>
                  {LEVELS.map((l) => (
                    <Th key={l} className="w-16 text-center">
                      {t(`soil.rating.${l}`)}
                    </Th>
                  ))}
                  <Th>{t("soilReport.cols.interpretation")}</Th>
                </tr>
              </thead>
              <tbody>
                {nutrientsRows.map((v) => {
                  const idx = v.rating ? levelIndex(v.rating) : null;
                  return (
                    <tr key={v.code}>
                      <Td className="font-medium">
                        {name(v)}
                        {v.unit && v.unit !== "ppm" ? <span className="text-muted-foreground"> ({v.unit})</span> : null}
                      </Td>
                      <Td className="text-right tabular-nums">{v.ppm === null ? <span className="text-muted-foreground">{t("soil.values.notMeasured")}</span> : n(v.ppm, 3)}</Td>
                      <Td className="text-right tabular-nums">{n(v.kg_acre)}</Td>
                      {LEVELS.map((l, i) => (
                        <Td key={l} className="px-0.5">
                          <div className={cn("h-3 rounded-sm", idx !== null && i < idx ? levelCell[i] : "bg-muted")} />
                        </Td>
                      ))}
                      <Td>{v.ppm === null ? null : v.rating ? <RatingBadge rating={v.rating} /> : null}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <dl className="space-y-2 rounded-lg border p-3 text-sm">
            {(["soil_texture", "soil_colour", "slope", "irrigation"] as const).map((code) => {
              const v = byCode.get(code);
              if (!v) return null;
              return (
                <div key={code}>
                  <dt className="text-xs text-muted-foreground">{name(v)}</dt>
                  <dd>{v.text ? option(v.text) : <span className="text-muted-foreground">{t("soil.values.notMeasured")}</span>}</dd>
                </div>
              );
            })}
          </dl>
        </div>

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
                    {n(first?.requirements[k] ?? (plan ? Math.max(0, plan.requirements[k]) : null))}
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
