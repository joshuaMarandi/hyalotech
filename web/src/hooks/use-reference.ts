"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";

const STATIC = { staleTime: 10 * 60_000 };

export function useRegions() {
  return useQuery({
    queryKey: ["ref", "regions"],
    ...STATIC,
    queryFn: async () => {
      const { data, error } = await createClient().from("regions").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useDistricts(regionId: number | null | undefined) {
  return useQuery({
    queryKey: ["ref", "districts", regionId],
    enabled: Boolean(regionId),
    ...STATIC,
    queryFn: async () => {
      const { data, error } = await createClient().from("districts").select("id, name").eq("region_id", regionId!).order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useWards(districtId: number | null | undefined) {
  return useQuery({
    queryKey: ["ref", "wards", districtId],
    enabled: Boolean(districtId),
    ...STATIC,
    queryFn: async () => {
      const { data, error } = await createClient().from("wards").select("id, name").eq("district_id", districtId!).order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useVillages(wardId: number | null | undefined) {
  return useQuery({
    queryKey: ["ref", "villages", wardId],
    enabled: Boolean(wardId),
    ...STATIC,
    queryFn: async () => {
      const { data, error } = await createClient().from("villages").select("id, name").eq("ward_id", wardId!).order("name");
      if (error) throw error;
      return data;
    },
  });
}

export type CropOption = { code: string; name: string };

/** Active crops with names in the current language. */
export function useCrops() {
  const locale = useLocale();
  return useQuery({
    queryKey: ["ref", "crops", locale],
    ...STATIC,
    queryFn: async (): Promise<CropOption[]> => {
      const { data, error } = await createClient().from("crops").select("code, name_en, name_sw").eq("is_active", true).order("sort_order");
      if (error) throw error;
      return data.map((c) => ({ code: c.code, name: locale === "sw" ? c.name_sw : c.name_en }));
    },
  });
}

/** crop code -> display name */
export function useCropNames(): (code: string | null | undefined) => string {
  const { data } = useCrops();
  return (code) => (code ? (data?.find((c) => c.code === code)?.name ?? code) : "");
}

export function useOfficerOptions(enabled = true) {
  return useQuery({
    queryKey: ["ref", "officers"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("field_officers_list")
        .select("id, full_name, email")
        .eq("is_active", true)
        .order("full_name");
      if (error) throw error;
      return data.map((o) => ({ value: o.id ?? "", label: o.full_name || o.email || "" }));
    },
  });
}

export function useRoles() {
  return useQuery({
    queryKey: ["ref", "roles"],
    ...STATIC,
    queryFn: async () => {
      const { data, error } = await createClient().from("roles").select("id, key, name").order("sort_order");
      if (error) throw error;
      return data;
    },
  });
}

/** Active field officers with their region, for assignment pickers. */
export function useOfficersWithRegion(enabled = true) {
  return useQuery({
    queryKey: ["ref", "officers-region"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("field_officers_list")
        .select("id, full_name, email, region_id, region_name")
        .eq("is_active", true)
        .order("full_name");
      if (error) throw error;
      return data.map((o) => ({ id: o.id ?? "", name: o.full_name || o.email || "", regionId: o.region_id, regionName: o.region_name }));
    },
  });
}

/** Surveys for filters and pickers; publishedOnly for assigning. */
export function useSurveyOptions(publishedOnly = false) {
  const locale = useLocale();
  return useQuery({
    queryKey: ["ref", "surveys", publishedOnly, locale],
    staleTime: 30_000,
    queryFn: async () => {
      let q = createClient().from("surveys").select("id, title, title_sw, status").is("deleted_at", null).order("title");
      if (publishedOnly) q = q.eq("status", "published");
      const { data, error } = await q;
      if (error) throw error;
      return data.map((s) => ({ value: s.id, label: locale === "sw" && s.title_sw ? s.title_sw : s.title, status: s.status }));
    },
  });
}

export type LibraryOption = { id: string; code: string; name: string; kind: string; crops: string[] };

/** Active pest library entries with names in the current language. */
export function usePestLibraryOptions() {
  const locale = useLocale();
  return useQuery({
    queryKey: ["ref", "pest-library", locale],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LibraryOption[]> => {
      const { data, error } = await createClient()
        .from("pest_library")
        .select("id, code, name_en, name_sw, kind, crops")
        .eq("is_active", true)
        .order(locale === "sw" ? "name_sw" : "name_en");
      if (error) throw error;
      return data.map((l) => ({ id: l.id, code: l.code, name: locale === "sw" ? l.name_sw : l.name_en, kind: l.kind, crops: l.crops }));
    },
  });
}
