"use client";

import { useMemo, useState } from "react";
import { Banknote, Package, Scale, Wheat } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatCard } from "@/components/shared/stat-card";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames } from "@/hooks/use-reference";
import { harvestsDataset, type HarvestRow } from "@/lib/datasets";
import { applyListQuery, type ListState } from "@/lib/list";
import { createClient } from "@/lib/supabase/client";
import { HARVEST_GRADES, HARVEST_UNITS, harvestSchema, unitHasKg } from "@/lib/validation";
import { SaleFormDialog } from "./sale-form-dialog";
import { FarmerCell, num, str, today, txt, useCropOptions, useDay, useFinanceFilters, useMoney } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, HarvestRow>();

/** kg shown as kg, or tonnes from 10 t up. */
export function useWeight() {
  const format = useFormatter();
  return (kg: number | string | null | undefined) => {
    if (kg === null || kg === undefined || kg === "") return "";
    const n = Number(kg);
    return Math.abs(n) >= 10_000
      ? `${format.number(n / 1000, { maximumFractionDigits: 2 })} t`
      : `${format.number(n, { maximumFractionDigits: 1 })} kg`;
  };
}

/** Totals of the harvests matching the list's filters. */
function HarvestSummary({ state }: { state: ListState }) {
  const t = useTranslations();
  const money = useMoney();
  const weight = useWeight();
  const totals = useQuery({
    queryKey: ["harvest-summary", state.q, state.filters],
    queryFn: async () => {
      const base = (createClient() as unknown as SupabaseClient).from("harvests_list").select("quantity_kg, sold_kg, remaining_kg, sold_amount_tzs, grade");
      const { data, error } = await applyListQuery(base, harvestsDataset, { ...state, sort: null }).limit(10000);
      if (error) throw error;
      const rows = (data ?? []) as Pick<HarvestRow, "quantity_kg" | "sold_kg" | "remaining_kg" | "sold_amount_tzs" | "grade">[];
      const grades: Record<string, number> = {};
      let harvested = 0;
      let sold = 0;
      let remaining = 0;
      let revenue = 0;
      for (const r of rows) {
        harvested += Number(r.quantity_kg ?? 0);
        sold += Number(r.sold_kg ?? 0);
        remaining += Number(r.remaining_kg ?? 0);
        revenue += Number(r.sold_amount_tzs ?? 0);
        const g = (r.grade ?? "").toUpperCase();
        if ((HARVEST_GRADES as readonly string[]).includes(g)) grades[g] = (grades[g] ?? 0) + Number(r.quantity_kg ?? 0);
      }
      return { harvested, sold, remaining, revenue, grades, capped: rows.length >= 10000 };
    },
  });

  if (totals.isPending) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }
  if (totals.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{totals.error.message}</p>;
  const d = totals.data;
  const gradeNote = HARVEST_GRADES.filter((g) => d.grades[g])
    .map((g) => `${g} ${weight(d.grades[g])}`)
    .join(" · ");
  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("finance.harvests.cards.harvested")} value={weight(d.harvested)} note={gradeNote || undefined} icon={Wheat} />
        <StatCard label={t("finance.harvests.cards.sold")} value={weight(d.sold)} icon={Package} />
        <StatCard label={t("finance.harvests.cards.remaining")} value={weight(d.remaining)} icon={Scale} />
        <StatCard label={t("finance.harvests.cards.revenue")} value={money(d.revenue)} icon={Banknote} />
      </div>
      {d.capped ? <p className="text-xs text-muted-foreground">{t("finance.harvests.cards.capped")}</p> : null}
    </div>
  );
}

/** Harvest batches with what was sold and what is left. */
export function HarvestsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const day = useDay();
  const weight = useWeight();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const filters = useFinanceFilters();
  const canSell = useCan("harvests", "create");
  const [saleFor, setSaleFor] = useState<HarvestRow | null>(null);
  const units = HARVEST_UNITS.map((u) => ({ value: u, label: t(`finance.units.${u}`) }));
  const grades = HARVEST_GRADES.map((g) => ({ value: g, label: g }));
  const fromHarvest = useMemo(
    () =>
      saleFor
        ? {
            id: saleFor.id ?? "",
            farmer: { id: saleFor.farmer_id ?? "", farmer_code: saleFor.farmer_code ?? "", full_name: saleFor.farmer_name ?? "", village_name: null },
            crop: saleFor.crop,
            unit: saleFor.unit ?? "kg",
            weight: saleFor.weight_per_unit_kg === null ? null : Number(saleFor.weight_per_unit_kg),
          }
        : null,
    [saleFor],
  );
  const unitText = (u: string | null) => (u ? t(`finance.units.${u}`) : "");

  const columns: DataTableColumn<HarvestRow>[] = [
    col.accessor("harvested_on", { header: t("finance.fields.harvestDate"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span> }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("farm_code", {
      header: t("finance.fields.farmPlot"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.plot_id ? c.row.original.plot_name : t("finance.wholeFarm")}</div>
        </div>
      ),
    }),
    col.accessor("season", { header: t("finance.fields.season"), cell: (c) => c.getValue() }),
    col.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{cropName(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.variety}</div>
        </div>
      ),
    }),
    col.accessor("yield_pct_of_target", {
      header: t("finance.harvests.vsTarget"),
      cell: (c) => {
        const r = c.row.original;
        const pct = c.getValue();
        const perAcre = r.yield_unit === "bags" ? r.actual_bags_per_acre : r.actual_kg_per_acre;
        if (pct === null && r.duration_status === null) return <span className="text-muted-foreground">-</span>;
        return (
          <div className="space-y-0.5 text-xs tabular-nums">
            {pct !== null ? (
              <div className="text-sm">
                {t("finance.harvests.yieldVsTarget", {
                  pct: format.number(Number(pct), { maximumFractionDigits: 0 }),
                  actual: format.number(Number(perAcre), { maximumFractionDigits: 1 }),
                  target: format.number(Number(r.yield_target), { maximumFractionDigits: 1 }),
                  unit: t(`reqs.targets.units.${(r.yield_unit ?? "kg") as "kg"}`),
                })}
              </div>
            ) : null}
            {r.duration_status ? (
              <StatusBadge tone={r.duration_status === "within" ? "success" : "warning"}>
                {t(`finance.harvests.duration.${r.duration_status as "within"}`, { days: r.duration_days ?? 0 })}
              </StatusBadge>
            ) : null}
          </div>
        );
      },
    }),
    col.accessor("quantity", {
      header: t("finance.fields.quantityHarvested"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm tabular-nums">
            <div className="whitespace-nowrap">{`${format.number(Number(c.getValue()))} ${unitText(r.unit)}`}</div>
            {r.activity_id ? <div className="text-xs text-muted-foreground">{t("finance.harvests.fromActivity")}</div> : null}
            <div className="text-xs text-muted-foreground">
              {r.needs_weight ? (
                <StatusBadge tone="warning">{t("finance.harvests.weightNeeded")}</StatusBadge>
              ) : unitHasKg(r.unit ?? "kg") ? null : (
                `${weight(r.quantity_kg)} (${t("finance.harvests.perUnit", { kg: format.number(Number(r.weight_per_unit_kg)) })})`
              )}
            </div>
          </div>
        );
      },
    }),
    col.accessor("grade", { header: t("finance.fields.grade"), cell: (c) => c.getValue() }),
    col.accessor("sold_kg", { header: t("finance.fields.quantitySold"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{weight(c.getValue())}</span> }),
    col.accessor("remaining_kg", {
      header: t("finance.fields.remainingStock"),
      cell: (c) =>
        c.getValue() === null ? (
          <span className="text-muted-foreground">-</span>
        ) : Number(c.getValue()) <= 0 ? (
          <StatusBadge tone="neutral">{t("finance.harvests.soldOut")}</StatusBadge>
        ) : (
          <span className="whitespace-nowrap font-medium tabular-nums">{weight(c.getValue())}</span>
        ),
    }),
  ];

  const fields: FieldSpec[] = [
    { name: "farmer_id", label: t("finance.fields.farmer"), type: "farmer", required: true, disabledWhenEditing: true },
    { name: "farm_id", label: t("finance.fields.farm"), type: "farm", farmerField: "farmer_id", required: true },
    { name: "plot_id", label: t("finance.fields.plot"), type: "plot", farmField: "farm_id", allowNone: t("finance.wholeFarm") },
    { name: "harvested_on", label: t("finance.fields.harvestDate"), type: "date", required: true, max: today(), span: "third" },
    { name: "quantity", label: t("finance.fields.quantityHarvested"), type: "number", required: true, span: "third" },
    { name: "unit", label: t("finance.fields.unit"), type: "select", options: units, required: true, span: "third" },
    { name: "weight_per_unit_kg", label: t("finance.fields.weightPerUnit"), type: "number", hint: t("finance.harvests.weightHint"), span: "third" },
    { name: "grade", label: t("finance.fields.grade"), type: "select", options: grades, allowNone: t("finance.notSet"), span: "third" },
    { name: "crop", label: t("finance.fields.crop"), type: "select", options: crops, allowNone: t("finance.fromFarm"), span: "third" },
    { name: "variety", label: t("finance.fields.variety"), type: "text", span: "half" },
    { name: "season", label: t("finance.fields.season"), type: "text", hint: t("finance.seasonHint"), span: "half" },
    { name: "notes", label: t("finance.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];

  return (
    <>
      <CrudPage
        mode={mode}
        newRoute
        title={t("nav.harvests")}
        prefix="finance.harvests"
        icon={Wheat}
        module="harvests"
        table="harvests"
        dataset={harvestsDataset}
        datasetKey="harvests"
        columns={columns}
        sortable={["harvested_on", "farmer_name", "quantity", "season", "remaining_kg"]}
        filters={[
          { key: "grade", label: t("finance.fields.grade"), options: grades },
          {
            key: "stock",
            label: t("finance.fields.remainingStock"),
            options: [
              { value: "left", label: t("finance.harvests.stockLeft") },
              { value: "sold_out", label: t("finance.harvests.soldOut") },
              { value: "weight", label: t("finance.harvests.weightNeeded") },
            ],
          },
          ...filters,
        ]}
        summary={(state) => <HarvestSummary state={state} />}
        onArchive={async (r) => (await createClient().rpc("delete_harvest", { p_harvest: r.id ?? "" })).error?.message}
        rowActions={(r) =>
          canSell && Number(r.remaining_kg) > 0 ? (
            <DropdownMenuItem onSelect={() => setSaleFor(r)}>
              <Banknote aria-hidden />
              {t("finance.sales.recordFromHarvest")}
            </DropdownMenuItem>
          ) : null
        }
        form={{
          fields,
          schema: harvestSchema,
          initialFarmer: (r) => (r.farmer_id ? { id: r.farmer_id, farmer_code: r.farmer_code ?? "", full_name: r.farmer_name ?? "", village_name: null } : null),
          toValues: (r) => ({
            farmer_id: r?.farmer_id ?? "",
            farm_id: r?.farm_id ?? "",
            plot_id: r?.plot_id ?? "",
            crop: r?.crop ?? "",
            variety: r?.variety ?? "",
            season: r?.season ?? "",
            harvested_on: r?.harvested_on ?? today(),
            quantity: str(r?.quantity),
            unit: r?.unit ?? "kg",
            weight_per_unit_kg: str(r?.weight_per_unit_kg),
            grade: r?.grade ?? "",
            notes: r?.notes ?? "",
          }),
          toRow: (v) => ({
            farmer_id: v.farmer_id,
            farm_id: v.farm_id,
            plot_id: txt(v.plot_id),
            crop: txt(v.crop),
            variety: txt(v.variety),
            season: txt(v.season),
            harvested_on: v.harvested_on,
            quantity: num(v.quantity),
            unit: v.unit,
            weight_per_unit_kg: unitHasKg(String(v.unit)) ? null : num(v.weight_per_unit_kg),
            grade: txt(v.grade),
            notes: txt(v.notes),
          }),
        }}
      />
      <SaleFormDialog
        open={saleFor !== null}
        sale={null}
        fromHarvest={fromHarvest}
        onOpenChange={(o) => !o && setSaleFor(null)}
      />
    </>
  );
}
