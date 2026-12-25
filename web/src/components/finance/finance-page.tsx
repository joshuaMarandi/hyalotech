"use client";

import Link from "next/link";
import { Landmark, Receipt, Wallet, Wheat } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import type { Translate } from "@/components/shared/crud/crud-page";
import { useCropNames } from "@/hooks/use-reference";
import { pnlDataset, type PnlRow } from "@/lib/datasets";
import { applyListQuery } from "@/lib/list";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { FarmerCell, useFinanceFilters, useMoney } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, PnlRow>();

/** Profit and loss per farmer, farm, crop and season (FR-FIN-04). */
export function FinancePage() {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const cropName = useCropNames();
  const filters = useFinanceFilters();
  const { state, update, setFilter, reset } = useListState(pnlDataset as never);
  const query = useList(pnlDataset, state);
  const links = [
    { href: "/farm-management/finance/expenses", label: t("nav.expenses"), icon: Receipt, show: useCan("expenses", "view") },
    { href: "/farm-management/finance/harvests", label: t("nav.harvests"), icon: Wheat, show: useCan("harvests", "view") },
    { href: "/farm-management/finance/loans", label: t("nav.loans"), icon: Landmark, show: useCan("loans", "view") },
  ].filter((l) => l.show);

  // Totals over every row that matches the filters, not just this page.
  const totals = useQuery({
    queryKey: ["finance-totals", state.q, state.filters],
    queryFn: async () => {
      const base = (createClient() as unknown as SupabaseClient).from("finance_pnl").select("expense_tzs, income_tzs");
      const { data, error } = await applyListQuery(base, pnlDataset, { ...state, sort: null }).limit(10000);
      if (error) throw error;
      const rows = (data ?? []) as { expense_tzs: number; income_tzs: number }[];
      const expense = rows.reduce((s, r) => s + Number(r.expense_tzs), 0);
      const income = rows.reduce((s, r) => s + Number(r.income_tzs), 0);
      return { expense, income, profit: income - expense };
    },
  });

  const profitClass = (v: number | null | undefined) => (Number(v) < 0 ? "text-destructive" : Number(v) > 0 ? "text-success" : "");

  const columns: DataTableColumn<PnlRow>[] = [
    col.accessor("season", { header: t("finance.fields.season"), cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{cropName(c.getValue()) || t("finance.noCrop")}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.farm_code ?? t("finance.wholeFarm")}</div>
        </div>
      ),
    }),
    col.accessor("expense_tzs", { header: t("finance.fields.expenses"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("income_tzs", { header: t("finance.fields.income"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("profit_tzs", {
      header: t("finance.fields.profit"),
      cell: (c) => <span className={cn("whitespace-nowrap font-medium tabular-nums", profitClass(c.getValue()))}>{money(c.getValue())}</span>,
    }),
  ];

  const filtered = Boolean(state.q) || Object.values(state.filters).some(Boolean);
  const tiles = [
    { key: "income", value: totals.data?.income, className: "" },
    { key: "expenses", value: totals.data?.expense, className: "" },
    { key: "profit", value: totals.data?.profit, className: profitClass(totals.data?.profit) },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.finance")}
        description={t("finance.overviewDescription")}
        actions={
          <>
            {links.map((l) => (
              <Button key={l.href} variant="outline" asChild>
                <Link href={l.href}>
                  <l.icon aria-hidden />
                  {l.label}
                </Link>
              </Button>
            ))}
          </>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.key} className="rounded-lg border bg-card p-3 shadow-sm">
            <div className="text-xs text-muted-foreground">{t(`finance.tiles.${tile.key}`)}</div>
            <div className={cn("text-2xl font-semibold tabular-nums", tile.className)}>{tile.value === undefined ? "-" : money(tile.value)}</div>
          </div>
        ))}
      </div>
      <DataTable
        tableId="finance-pnl"
        toolbar={<ExportMenu dataset="finance-pnl" module="finance" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["season", "farmer_name", "crop", "expense_tzs", "income_tzs", "profit_tzs"]}
        searchPlaceholder={t("finance.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        filters={
          <>
            {filters.map((f) => (
              <FilterSelect key={f.key} label={f.label} value={state.filters[f.key]} onChange={(v) => setFilter(f.key, v)} options={f.options} />
            ))}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: Wallet,
          title: filtered ? t("table.noMatches") : t("finance.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("finance.emptyDescription"),
        }}
      />
    </>
  );
}
