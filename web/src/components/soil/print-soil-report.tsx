"use client";

import { Printer } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCropNames } from "@/hooks/use-reference";
import { SoilReportTable, useCropRequirements, useSoilResult } from "./soil-report";
import { useSample } from "./sample-sheet";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
      <dd>{value || "-"}</dd>
    </div>
  );
}

/** A4 layout of one approved sample's report. Only approved samples print. */
export function PrintSoilReport({ id }: { id: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const sample = useSample(id);
  const result = useSoilResult(id);
  const requirements = useCropRequirements(sample.data?.crop);
  const s = sample.data;

  if (sample.isPending || result.isPending) return <Skeleton className="mx-auto mt-10 h-96 max-w-3xl" />;
  if (!s || !result.data || s.status !== "approved") {
    return <p className="mx-auto mt-10 max-w-3xl p-6 text-sm text-muted-foreground">{t("soil.print.notAvailable")}</p>;
  }
  const date = (v: string | null) => (v ? format.dateTime(new Date(v), { dateStyle: "long" }) : "");

  return (
    <div className="mx-auto max-w-3xl bg-background p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <Button onClick={() => window.print()}>
          <Printer aria-hidden />
          {t("soil.print.print")}
        </Button>
      </div>
      <header className="mb-6 flex items-start justify-between border-b pb-4">
        <div>
          <p className="text-sm font-semibold text-primary">{t("common.company")}</p>
          <h1 className="text-2xl font-semibold">{t("soil.print.title")}</h1>
        </div>
        <div className="text-right text-sm">
          <div className="font-medium tabular-nums">{s.sample_code}</div>
          <div className="text-muted-foreground">{t("soil.print.issued", { date: date(new Date().toISOString()) })}</div>
        </div>
      </header>
      <section className="mb-6 grid gap-x-8 gap-y-1 sm:grid-cols-2 print:grid-cols-2">
        <dl className="space-y-1">
          <Row label={t("soil.fields.farmer")} value={`${s.farmer_name ?? ""} (${s.farmer_code ?? ""})`} />
          <Row label={t("farms.fields.farmId")} value={[s.farm_code, s.farm_name].filter(Boolean).join(" - ")} />
          <Row label={t("geo.region")} value={s.region_name} />
          <Row label={t("soil.fields.crop")} value={cropName(s.crop)} />
        </dl>
        <dl className="space-y-1">
          <Row label={t("soil.fields.sampledOn")} value={date(s.sampled_on)} />
          <Row label={t("soil.fields.depth")} value={s.depth_cm ? `${s.depth_cm} cm` : ""} />
          <Row label={t("soil.fields.lab")} value={s.lab_name} />
          <Row label={t("soil.fields.analysedOn")} value={date(result.data.analysed_on)} />
          <Row label={t("soil.fields.labReference")} value={result.data.lab_reference} />
        </dl>
      </section>
      <SoilReportTable result={result.data} requirements={requirements.data ?? []} cropName={cropName(s.crop)} />
      <footer className="mt-10 border-t pt-4 text-xs text-muted-foreground">{t("soil.print.footer")}</footer>
    </div>
  );
}
