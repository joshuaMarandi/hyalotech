"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/database.types";
import type { RefBand, SoilReference } from "@/lib/soil/reference";

export type SoilParameter = Tables<"soil_parameters">;
export type ResultValue = { parameter_id: number; value_num: number | null; value_text: string | null };
export type RequirementRow = Tables<"crop_requirements">;

/** Active soil parameters in display order. */
export function useSoilParameters(includeInactive = false) {
  return useQuery({
    queryKey: ["ref", "soil-parameters", includeInactive],
    staleTime: 60_000,
    queryFn: async () => {
      let q = createClient().from("soil_parameters").select("*").order("display_order").order("id");
      if (!includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data as SoilParameter[];
    },
  });
}

export function useParameterName() {
  const locale = useLocale();
  return (p: Pick<SoilParameter, "name_en" | "name_sw"> | null | undefined) => (p ? (locale === "sw" ? p.name_sw : p.name_en) : "");
}

/** Measured values of one sample. */
export function useResultValues(sampleId: string | null | undefined) {
  return useQuery({
    queryKey: ["soil-values", sampleId],
    enabled: Boolean(sampleId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("soil_result_values")
        .select("parameter_id, value_num, value_text")
        .eq("sample_id", sampleId!);
      if (error) throw error;
      return data as ResultValue[];
    },
  });
}

/** Five-level requirements of a crop, by parameter code. */
export function useRequirementMap(crop: string | null | undefined) {
  return useQuery({
    queryKey: ["crop-requirements", "map", crop],
    enabled: Boolean(crop),
    queryFn: async () => {
      const { data, error } = await createClient().from("crop_requirements").select("*").eq("crop", crop!);
      if (error) throw error;
      return new Map((data as RequirementRow[]).filter((r) => r.parameter_code).map((r) => [r.parameter_code!, r]));
    },
  });
}

export function useSamplePoints(sampleId: string | null | undefined) {
  return useQuery({
    queryKey: ["sample-points", sampleId],
    enabled: Boolean(sampleId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("soil_sample_points")
        .select("id, position, lat, lng, label, accuracy_m")
        .eq("sample_id", sampleId!)
        .order("position");
      if (error) throw error;
      return data;
    },
  });
}

export function useFarmPlots(farmId: string | null | undefined) {
  return useQuery({
    queryKey: ["plots", farmId],
    enabled: Boolean(farmId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("plots")
        .select("id, name, area_ha, is_whole_farm")
        .eq("farm_id", farmId!)
        .is("deleted_at", null)
        .order("is_whole_farm", { ascending: false })
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

/** Soil test configuration references with their bands (Settings). */
export function useSoilReferences() {
  return useQuery({
    queryKey: ["ref", "soil-references"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("soil_reference_ranges")
        .select("*, soil_reference_bands(position, level, label_en, label_sw, range_text, upper, upper_inclusive)")
        .order("display_order")
        .order("id");
      if (error) throw error;
      return (data ?? []).map((r) => {
        const { soil_reference_bands: bands, ...rest } = r as typeof r & { soil_reference_bands: RefBand[] };
        return { ...rest, convert_factor: Number(rest.convert_factor), bands: [...(bands ?? [])].sort((a, b) => a.position - b.position) } as SoilReference;
      });
    },
  });
}
