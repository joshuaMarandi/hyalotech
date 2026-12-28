"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Receipt } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCropNames } from "@/hooks/use-reference";
import { expensesDataset, type ExpenseRow } from "@/lib/datasets";
import { useExpenseStructure, useLocalName } from "./expense-data";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { FarmerCell, useDay, useFinanceFilters, useMoney } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, ExpenseRow>();

export function ExpensesPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const router = useRouter();
  const format = useFormatter();
  const money = useMoney();
  const day = useDay();
  const cropName = useCropNames();
  const localName = useLocalName();
  const filters = useFinanceFilters();
  const structure = useExpenseStructure(true);
  const [dialog, setDialog] = useState<{ open: boolean; row: ExpenseRow | null }>({ open: false, row: null });

  if (mode !== "list") {
    return (
      <ExpenseFormDialog
        open
        expense={null}
        onOpenChange={(o) => {
          if (o) return;
          if (mode === "dialog") router.back();
          else router.push("/farm-management/finance/expenses");
        }}
      />
    );
  }

  const categories = (structure.data?.categories ?? []).map((c) => ({ value: c.code, label: localName(c) }));
  const subcategories = (structure.data?.subcategories ?? []).map((s) => ({
    value: s.id,
    label: `${localName(s)} (${localName(structure.data?.categories.find((c) => c.code === s.category_code))})`,
  }));

  const columns: DataTableColumn<ExpenseRow>[] = [
    col.accessor("spent_on", { header: t("finance.fields.date"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span> }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("category_code", {
      header: t("finance.fields.category"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="min-w-44 text-sm">
            <div>{r.category_code ? localName({ name_en: r.category_name_en, name_sw: r.category_name_sw }) : t("finance.noCategory")}</div>
            <div className="text-xs text-muted-foreground">
              {[localName({ name_en: r.subcategory_name_en, name_sw: r.subcategory_name_sw }), r.item_name].filter(Boolean).join(" · ")}
            </div>
            {r.activity_type ? (
              <StatusBadge tone="info" className="mt-1">
                {t("finance.fromActivity", { type: t(`activities.types.${r.activity_type}`) })}
              </StatusBadge>
            ) : null}
            {r.needs_review ? (
              <StatusBadge tone="warning" className="mt-1">
                {t("finance.needsReview")}
              </StatusBadge>
            ) : null}
          </div>
        );
      },
    }),
    col.accessor("farm_code", {
      header: t("finance.fields.farmPlot"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{r.farm_code ?? t("finance.allFarms")}</div>
            <div className="text-xs text-muted-foreground">
              {[r.plot_id ? (r.plot_is_whole_farm ? t("finance.wholeFarm") : r.plot_name) : null, cropName(r.crop), r.season].filter(Boolean).join(" · ")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("quantity", {
      header: t("finance.fields.quantity"),
      cell: (c) =>
        c.getValue() ? (
          <span className="whitespace-nowrap tabular-nums">{`${format.number(Number(c.getValue()))} ${t(`finance.qtyUnits.${c.row.original.quantity_unit}`)}`}</span>
        ) : null,
    }),
    col.accessor("description", {
      header: t("finance.fields.description"),
      cell: (c) => (
        <div className="flex max-w-64 items-start gap-1.5 text-sm">
          <span className="line-clamp-2">{c.getValue()}</span>
          {c.row.original.receipt_count ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground" title={t("finance.receipts.count", { count: c.row.original.receipt_count })}>
              <Paperclip className="size-3.5" aria-hidden />
              <span className="tabular-nums">{c.row.original.receipt_count}</span>
              <span className="sr-only">{t("finance.receipts.count", { count: c.row.original.receipt_count })}</span>
            </span>
          ) : null}
        </div>
      ),
    }),
    col.accessor("amount_tzs", { header: t("finance.fields.amount"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
  ];

  return (
    <>
      <CrudPage
        mode={mode}
        newRoute
        title={t("nav.expenses")}
        prefix="finance.expenses"
        icon={Receipt}
        module="expenses"
        table="farm_expenses"
        dataset={expensesDataset}
        datasetKey="expenses"
        columns={columns}
        sortable={["spent_on", "farmer_name", "category_code", "amount_tzs"]}
        filters={[
          { key: "category", label: t("finance.fields.mainCategory"), options: categories },
          { key: "subcategory", label: t("finance.fields.subcategory"), options: subcategories },
          { key: "review", label: t("finance.needsReview"), options: [{ value: "yes", label: t("finance.needsReview") }] },
          ...filters,
        ]}
        customForm={{ onAdd: () => setDialog({ open: true, row: null }), onEdit: (row) => setDialog({ open: true, row }) }}
      />
      <ExpenseFormDialog open={dialog.open} expense={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
    </>
  );
}
