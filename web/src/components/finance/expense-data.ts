"use client";

import { useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

export type ExpenseCategory = { code: string; name_en: string; name_sw: string; position: number; is_active: boolean };
export type ExpenseSubcategory = { id: string; category_code: string; name_en: string; name_sw: string; position: number; is_active: boolean };

/** Main categories and subcategories, in their admin-set order. */
export function useExpenseStructure(includeInactive = false) {
  return useQuery({
    queryKey: ["ref", "expense-structure", includeInactive],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const supabase = createClient();
      let cats = supabase.from("expense_categories").select("code, name_en, name_sw, position, is_active").order("position");
      let subs = supabase.from("expense_subcategories").select("id, category_code, name_en, name_sw, position, is_active").order("position");
      if (!includeInactive) {
        cats = cats.eq("is_active", true);
        subs = subs.eq("is_active", true);
      }
      const [c, s] = await Promise.all([cats, subs]);
      if (c.error) throw c.error;
      if (s.error) throw s.error;
      return { categories: c.data as ExpenseCategory[], subcategories: s.data as ExpenseSubcategory[] };
    },
  });
}

/** The name of a category or subcategory in the user's language. */
export function useLocalName() {
  const locale = useLocale();
  return (row: { name_en: string | null; name_sw: string | null } | null | undefined) =>
    (locale === "sw" ? row?.name_sw || row?.name_en : row?.name_en || row?.name_sw) ?? "";
}

/** Items already used under a subcategory, for suggestions. */
export function useExpenseItems(subcategoryId: string) {
  return useQuery({
    queryKey: ["ref", "expense-items", subcategoryId],
    enabled: Boolean(subcategoryId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("expense_items")
        .select("id, name")
        .eq("subcategory_id", subcategoryId)
        .eq("is_active", true)
        .order("name")
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
}

/** A farm's plots, the whole-farm plot first. */
export function useFarmPlots(farmId: string) {
  return useQuery({
    queryKey: ["farm-plots", farmId],
    enabled: Boolean(farmId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("plots")
        .select("id, name, area_ha, is_whole_farm")
        .eq("farm_id", farmId)
        .is("deleted_at", null)
        .order("is_whole_farm", { ascending: false })
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}
