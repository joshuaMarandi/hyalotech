"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { useCrops, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { CrudFilter } from "@/components/shared/crud/crud-page";

/** Shillings without decimals, e.g. "TSh 120,000". */
export function useMoney() {
  const format = useFormatter();
  return (v: number | string | null | undefined) =>
    v === null || v === undefined || v === "" ? "" : format.number(Number(v), { style: "currency", currency: "TZS", maximumFractionDigits: 0 });
}

export function useDay() {
  const format = useFormatter();
  return (d: string | null | undefined) => (d ? format.dateTime(new Date(`${d.slice(0, 10)}T00:00:00`), { dateStyle: "medium" }) : "");
}

export function useCropOptions() {
  return (useCrops().data ?? []).map((c) => ({ value: c.code, label: c.name }));
}

/** Seasons used so far, newest first. */
export function useSeasons() {
  return useQuery({
    queryKey: ["finance-seasons"],
    queryFn: async () => {
      const { data, error } = await createClient().from("finance_pnl").select("season").limit(2000);
      if (error) throw error;
      return [...new Set(data.map((r) => r.season).filter((s): s is string => Boolean(s)))].sort().reverse();
    },
  });
}

/** Region, crop and season filters shared by the finance lists. */
export function useFinanceFilters(): CrudFilter[] {
  const t = useTranslations();
  const regions = useRegions();
  const seasons = useSeasons();
  const crops = useCropOptions();
  return [
    { key: "season", label: t("finance.fields.season"), options: (seasons.data ?? []).map((s) => ({ value: s, label: s })) },
    { key: "crop", label: t("finance.fields.crop"), options: crops },
    { key: "region", label: t("geo.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
  ];
}

export function FarmerCell({ name, code }: { name: string | null; code: string | null }) {
  return (
    <div className="min-w-36">
      <div className="font-medium">{name}</div>
      <div className="text-xs text-muted-foreground">{code}</div>
    </div>
  );
}

export const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
export const num = (v: string | boolean | string[] | undefined) => {
  const s = typeof v === "string" ? v.trim().replace(",", ".") : "";
  return s === "" ? null : Number(s);
};
export const txt = (v: string | boolean | string[] | undefined) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
export const today = () => new Date().toISOString().slice(0, 10);
