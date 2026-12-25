"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/database.types";
import type { SampleStatus } from "@/lib/datasets";
import { classify, SOIL_PARAMETERS, valueFor, type SoilClass, type SoilParameter, type SoilResultValues } from "@/lib/soil/engine";

export const sampleTone: Record<SampleStatus, StatusTone> = {
  collected: "neutral",
  dispatched: "info",
  received: "info",
  in_analysis: "info",
  results_uploaded: "warning",
  verified: "warning",
  approved: "success",
};

export const classTone: Record<SoilClass, StatusTone> = {
  deficient: "danger",
  low: "warning",
  optimal: "success",
  high: "info",
};

/** Default display units, used when a crop has no requirement row. */
export const PARAMETER_UNITS: Record<SoilParameter, string> = {
  ph: "",
  organic_matter: "%",
  nitrogen: "%",
  phosphorus: "mg/kg",
  potassium: "cmol/kg",
  calcium: "cmol/kg",
  magnesium: "cmol/kg",
  sulphur: "mg/kg",
  zinc: "mg/kg",
  boron: "mg/kg",
  ec: "dS/m",
};

export type SoilResultRow = Tables<"soil_results">;
export type CropRequirement = Tables<"crop_requirements">;

export function toResultValues(r: SoilResultRow): SoilResultValues {
  return {
    ph: r.ph,
    organic_matter_pct: r.organic_matter_pct,
    nitrogen_pct: r.nitrogen_pct,
    phosphorus_mgkg: r.phosphorus_mgkg,
    potassium_cmolkg: r.potassium_cmolkg,
    calcium_cmolkg: r.calcium_cmolkg,
    magnesium_cmolkg: r.magnesium_cmolkg,
    ec_dsm: r.ec_dsm,
    micronutrients: (r.micronutrients ?? {}) as SoilResultValues["micronutrients"],
  };
}

export function useSoilResult(sampleId: string | null | undefined) {
  return useQuery({
    queryKey: ["soil-result", sampleId],
    enabled: Boolean(sampleId),
    queryFn: async () => {
      const { data, error } = await createClient().from("soil_results").select("*").eq("sample_id", sampleId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCropRequirements(crop: string | null | undefined) {
  return useQuery({
    queryKey: ["crop-requirements", crop],
    enabled: Boolean(crop),
    queryFn: async () => {
      const { data, error } = await createClient().from("crop_requirements").select("*").eq("crop", crop!);
      if (error) throw error;
      return data;
    },
  });
}

export type ReportLine = {
  parameter: SoilParameter;
  value: number;
  unit: string;
  range: { deficient_below: number | null; min: number; max: number } | null;
  soilClass: SoilClass | null;
};

export function reportLines(result: SoilResultRow, requirements: CropRequirement[]): ReportLine[] {
  const values = toResultValues(result);
  // Only rows with the old three-level thresholds; five-level rows are shown by RatedValuesTable.
  const legacy = requirements.flatMap((r) =>
    r.parameter && r.optimal_min !== null && r.optimal_max !== null ? [{ ...r, optimal_min: r.optimal_min, optimal_max: r.optimal_max }] : [],
  );
  const byParam = new Map(legacy.map((r) => [r.parameter as SoilParameter, r]));
  return SOIL_PARAMETERS.flatMap((parameter) => {
    const value = valueFor(values, parameter);
    if (value === null) return [];
    const req = byParam.get(parameter);
    return [
      {
        parameter,
        value,
        unit: req?.unit && req.unit !== "pH" ? req.unit : PARAMETER_UNITS[parameter],
        range: req ? { deficient_below: req.deficient_below, min: req.optimal_min, max: req.optimal_max } : null,
        soilClass: req ? classify(value, req) : null,
      },
    ];
  });
}

/** The soil test table: value, the crop's optimal range and the class. */
export function SoilReportTable({ result, requirements, cropName }: { result: SoilResultRow; requirements: CropRequirement[]; cropName: string }) {
  const t = useTranslations("soil");
  const format = useFormatter();
  const lines = reportLines(result, requirements);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 3 });
  const counts = lines.reduce<Record<string, number>>((acc, l) => {
    if (l.soilClass) acc[l.soilClass] = (acc[l.soilClass] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {requirements.length
          ? t("report.summary", { crop: cropName, short: (counts.deficient ?? 0) + (counts.low ?? 0), optimal: counts.optimal ?? 0, high: counts.high ?? 0 })
          : t("report.noRequirements", { crop: cropName })}
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("report.parameter")}</TableHead>
              <TableHead className="text-right">{t("report.value")}</TableHead>
              <TableHead className="text-right">{t("report.optimalRange")}</TableHead>
              <TableHead>{t("report.class")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.parameter}>
                <TableCell className="font-medium">{t(`params.${l.parameter}`)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {n(l.value)} <span className="text-muted-foreground">{l.unit}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{l.range ? `${n(l.range.min)} - ${n(l.range.max)}` : "-"}</TableCell>
                <TableCell>
                  {l.soilClass ? <StatusBadge tone={classTone[l.soilClass]}>{t(`class.${l.soilClass}`)}</StatusBadge> : <span className="text-muted-foreground">-</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {result.texture || result.cec_cmolkg !== null ? (
        <p className="text-sm text-muted-foreground">
          {[result.texture ? `${t("fields.texture")}: ${t(`texture.${result.texture as "loam"}`)}` : null, result.cec_cmolkg !== null ? `${t("fields.cec")}: ${n(result.cec_cmolkg)} cmol/kg` : null]
            .filter(Boolean)
            .join(" | ")}
        </p>
      ) : null}
    </div>
  );
}
