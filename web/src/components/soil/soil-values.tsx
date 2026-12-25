"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import { hasBounds, LEVELS, markerPosition, rate, type Rating } from "@/lib/soil/rating";
import { useParameterName, useRequirementMap, useResultValues, useSoilParameters, type RequirementRow, type ResultValue, type SoilParameter } from "./soil-data";

export const ratingTone: Record<Rating, StatusTone> = {
  very_low: "danger",
  low: "warning",
  moderate: "success",
  high: "info",
  very_high: "info",
  not_rated: "neutral",
  not_measured: "neutral",
};

const bandClass = ["bg-danger/70", "bg-warning/70", "bg-success/70", "bg-info/60", "bg-info"];

export type RatedLine = {
  parameter: SoilParameter;
  value: number | null;
  text: string | null;
  requirement: RequirementRow | undefined;
  rating: Rating | null;
};

export function ratedLines(params: SoilParameter[], values: ResultValue[], reqs: Map<string, RequirementRow> | undefined): RatedLine[] {
  const byId = new Map(values.map((v) => [v.parameter_id, v]));
  return params.map((p) => {
    const v = byId.get(p.id);
    const value = v?.value_num === null || v?.value_num === undefined ? null : Number(v.value_num);
    const requirement = reqs?.get(p.code);
    return {
      parameter: p,
      value,
      text: v?.value_text ?? null,
      requirement,
      rating: p.kind === "numeric" ? (p.ratable ? rate(value, requirement) : value === null ? "not_measured" : null) : null,
    };
  });
}

/**
 * Five coloured bands with the measured value marked. The text rating is
 * always shown next to it, so colour is never the only signal.
 */
export function BandChart({ value, requirement, label }: { value: number; requirement: RequirementRow; label: string }) {
  const t = useTranslations("soil.rating");
  if (!hasBounds(requirement)) return null;
  const pos = markerPosition(value, requirement);
  const bounds = [requirement.bound_1, requirement.bound_2, requirement.bound_3, requirement.bound_4];
  return (
    <div className="w-full min-w-36 max-w-64" role="img" aria-label={t("chartLabel", { name: label, rating: t(rate(value, requirement)) })}>
      <div className="relative flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {LEVELS.map((l, i) => (
          <div key={l} className={cn("flex-1", bandClass[i])} title={t(l)} />
        ))}
        <div className="absolute inset-y-[-3px] w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${pos * 100}%` }} />
      </div>
      <div className="mt-0.5 grid grid-cols-5 text-[10px] leading-3 text-muted-foreground tabular-nums">
        <span />
        {bounds.map((b, i) => (
          <span key={i} className="-translate-x-1/2 text-left">
            {b}
          </span>
        ))}
      </div>
    </div>
  );
}

export function RatingBadge({ rating }: { rating: Rating }) {
  const t = useTranslations("soil.rating");
  return <StatusBadge tone={ratingTone[rating]}>{t(rating)}</StatusBadge>;
}

/** Every parameter of a sample with its rating against the crop. */
export function RatedValuesTable({ sampleId, crop, showMissing = true }: { sampleId: string; crop: string | null; showMissing?: boolean }) {
  const t = useTranslations("soil");
  const format = useFormatter();
  const name = useParameterName();
  const params = useSoilParameters();
  const values = useResultValues(sampleId);
  const reqs = useRequirementMap(crop);

  if (params.isPending || values.isPending) return <Skeleton className="h-64 w-full" />;
  const lines = ratedLines(params.data ?? [], values.data ?? [], reqs.data).filter((l) => showMissing || l.value !== null || l.text);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 3 });
  const needsReview = [...(reqs.data?.values() ?? [])].some((r) => r.needs_review);

  return (
    <div className="space-y-3">
      {needsReview ? <p className="rounded-lg bg-warning-bg p-3 text-sm text-warning">{t("rating.needsReview")}</p> : null}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("report.parameter")}</TableHead>
              <TableHead className="text-right">{t("report.value")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("rating.chart")}</TableHead>
              <TableHead>{t("report.class")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.parameter.id}>
                <TableCell className="font-medium">{name(l.parameter)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.value !== null ? (
                    <>
                      {n(l.value)} <span className="text-muted-foreground">{l.parameter.unit}</span>
                    </>
                  ) : l.text ? (
                    t.has(`options.${l.text}` as "options.loam") ? t(`options.${l.text}` as "options.loam") : l.text
                  ) : (
                    <span className="text-muted-foreground">{t("values.notMeasured")}</span>
                  )}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {l.value !== null && l.requirement && hasBounds(l.requirement) ? <BandChart value={l.value} requirement={l.requirement} label={name(l.parameter)} /> : null}
                </TableCell>
                <TableCell>{l.rating && l.rating !== "not_measured" ? <RatingBadge rating={l.rating} /> : <span className="text-muted-foreground">-</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
