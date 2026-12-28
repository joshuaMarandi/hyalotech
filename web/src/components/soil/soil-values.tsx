"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import type { Rating } from "@/lib/soil/rating";
import { bandPosition, classify, deriveValues, pickReference, textureClassOf, type Classified, type RefBand, type RefLevel } from "@/lib/soil/reference";
import { useParameterName, useResultValues, useSoilParameters, useSoilReferences, type SoilParameter } from "./soil-data";

export const ratingTone: Record<Rating, StatusTone> = {
  very_low: "danger",
  low: "warning",
  moderate: "success",
  high: "info",
  very_high: "info",
  not_rated: "neutral",
  not_measured: "neutral",
};

/** Colours of the five levels; class bands (pH, EC, C/N, ESP) use shades of one colour. */
export const levelBandClass: Record<RefLevel, string> = {
  very_low: "bg-danger/70",
  low: "bg-warning/70",
  moderate: "bg-success/70",
  high: "bg-info/60",
  very_high: "bg-info",
};
/** The template's interpretation colours (VLow, Low, Med, High) and one darker for very high. */
const reportLevelClass: Record<RefLevel, string> = {
  very_low: "bg-[#F3EAD8]",
  low: "bg-[#DCC9A6]",
  moderate: "bg-[#C9AF82]",
  high: "bg-[#B8956A]",
  very_high: "bg-[#8B6B3E]",
};
const reportShades = ["bg-[#F3EAD8]", "bg-[#E8D9B5]", "bg-[#DCC9A6]", "bg-[#C9AF82]", "bg-[#B8956A]", "bg-[#A07F55]", "bg-[#8B6B3E]"];
const classShades = ["bg-primary/15", "bg-primary/25", "bg-primary/35", "bg-primary/45", "bg-primary/55", "bg-primary/65", "bg-primary/75", "bg-primary/85", "bg-primary/90", "bg-primary"];

export function useBandLabel() {
  const t = useTranslations("soil.rating");
  const locale = useLocale();
  return (b: RefBand) => (b.level && !b.label_en ? t(b.level) : (locale === "sw" ? b.label_sw : b.label_en) || b.label_en || (b.level ? t(b.level) : ""));
}

/**
 * Bands with the measured value marked. `report` uses the colours of the
 * client's soil report template (browns for the levels).
 */
export function BandsBar({
  bands,
  bandIndex,
  position,
  label,
  palette = "app",
  className,
}: {
  bands: RefBand[];
  bandIndex: number;
  position: number;
  label: string;
  palette?: "app" | "report";
  className?: string;
}) {
  const t = useTranslations("soil.rating");
  const bandLabel = useBandLabel();
  const colour = (b: RefBand, i: number) =>
    palette === "report"
      ? (b.level ? reportLevelClass[b.level] : reportShades[Math.min(reportShades.length - 1, Math.round((i / Math.max(1, bands.length - 1)) * (reportShades.length - 1)))])
      : b.level
        ? levelBandClass[b.level]
        : classShades[Math.min(classShades.length - 1, Math.round((i / Math.max(1, bands.length - 1)) * (classShades.length - 1)))];
  return (
    <div className={cn("w-full min-w-40", className)} role="img" aria-label={t("chartLabel", { name: label, rating: bandLabel(bands[bandIndex]) })}>
      <div className="relative flex h-3 gap-0.5 overflow-hidden rounded-full">
        {bands.map((b, i) => (
          <div key={b.position} className={cn("flex-1", colour(b, i))} title={`${bandLabel(b)}: ${b.range_text}`} />
        ))}
        <div className="absolute inset-y-[-3px] w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card print:bg-black" style={{ left: `${position * 100}%` }} />
      </div>
      <div className="mt-1 flex text-[10px] leading-3 text-muted-foreground tabular-nums">
        {bands.map((b, i) => (
          <span key={b.position} className={cn("flex-1 truncate text-center", i === bandIndex && "font-semibold text-foreground")}>
            {b.range_text}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One graph per parameter: the reference bands with the value marked. */
export function ReferenceBandChart({ c, label, className }: { c: Classified; label: string; className?: string }) {
  const bands = [...c.reference.bands].sort((a, b) => a.position - b.position);
  return <BandsBar bands={bands} bandIndex={c.bandIndex} position={bandPosition(c)} label={label} className={className} />;
}

export function BandBadge({ band }: { band: RefBand }) {
  const label = useBandLabel()(band);
  const tone: StatusTone = band.level ? ratingTone[band.level] : "neutral";
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

export type ClassifiedLine = {
  key: string;
  name: string;
  unit: string;
  /** Lab value in the parameter's unit. */
  value: number | null;
  text: string | null;
  classified: Classified | null;
  parameter: SoilParameter | null;
};

/** Every parameter of a sample, classified with the references; C/N and ESP are worked out. */
export function useClassifiedLines(sampleId: string | null | undefined) {
  const name = useParameterName();
  const locale = useLocale();
  const params = useSoilParameters();
  const values = useResultValues(sampleId);
  const refs = useSoilReferences();
  const pending = params.isPending || values.isPending || refs.isPending;
  const byId = new Map((values.data ?? []).map((v) => [v.parameter_id, v]));
  const byCode: Record<string, number | null> = {};
  for (const p of params.data ?? []) {
    const v = byId.get(p.id);
    byCode[p.code] = v?.value_num === null || v?.value_num === undefined ? null : Number(v.value_num);
  }
  const textureText = (params.data ?? []).map((p) => (p.code === "soil_texture" ? byId.get(p.id)?.value_text : null)).find(Boolean) ?? null;
  const texture = textureClassOf(textureText);
  const references = refs.data ?? [];
  const lines: ClassifiedLine[] = (params.data ?? []).map((p) => {
    const v = byId.get(p.id);
    const value = byCode[p.code];
    const ref = p.kind === "numeric" ? pickReference(references, { parameter_code: p.code }, { texture }) : null;
    return { key: p.code, name: name(p), unit: p.unit, value, text: v?.value_text ?? null, classified: classify(value, ref), parameter: p };
  });
  const derived = deriveValues(byCode, references, { texture });
  for (const key of ["c_n_ratio", "esp"] as const) {
    const ref = pickReference(references, { derive: key });
    if (!ref) continue;
    lines.push({ key, name: locale === "sw" ? ref.name_sw : ref.name_en, unit: ref.unit, value: derived[key], text: null, classified: classify(derived[key], ref), parameter: null });
  }
  return { pending, lines, texture, error: params.error ?? values.error ?? refs.error };
}

/** Lab results with a level graph for every parameter (Lab results screen). */
export function ClassifiedResults({ sampleId, showMissing = false }: { sampleId: string; showMissing?: boolean }) {
  const t = useTranslations("soil");
  const format = useFormatter();
  const { pending, lines, texture } = useClassifiedLines(sampleId);
  if (pending) return <Skeleton className="h-64 w-full" />;
  const shown = lines.filter((l) => showMissing || l.value !== null || l.text);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 3 });
  const unrated = shown.filter((l) => l.value !== null && !l.classified);
  return (
    <div className="space-y-3">
      {texture ? <p className="text-xs text-muted-foreground">{t("reference.textureUsed", { texture: t(`reference.texture.${texture}`) })}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {shown
          .filter((l) => l.classified)
          .map((l) => (
            <div key={l.key} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{l.name}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {n(l.value!)} {l.unit}
                    {l.classified && Number(l.classified.reference.convert_factor) !== 1 ? ` = ${n(l.classified.value)} ${l.classified.reference.unit}` : ""}
                  </div>
                </div>
                <BandBadge band={l.classified!.band} />
              </div>
              <ReferenceBandChart c={l.classified!} label={l.name} />
            </div>
          ))}
      </div>
      {unrated.length || shown.some((l) => l.text) ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("report.parameter")}</TableHead>
                <TableHead className="text-right">{t("report.value")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...unrated, ...shown.filter((l) => l.text)].map((l) => (
                <TableRow key={l.key}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {l.value !== null ? `${n(l.value)} ${l.unit}` : l.text ? (t.has(`options.${l.text}` as "options.loam") ? t(`options.${l.text}` as "options.loam") : l.text) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {unrated.length ? <p className="border-t p-2 text-xs text-muted-foreground">{t("reference.noReference")}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function RatingBadge({ rating }: { rating: Rating }) {
  const t = useTranslations("soil.rating");
  return <StatusBadge tone={ratingTone[rating]}>{t(rating)}</StatusBadge>;
}
