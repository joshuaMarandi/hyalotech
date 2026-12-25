"use client";

import { Receipt } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCropNames } from "@/hooks/use-reference";
import { expensesDataset, type ExpenseRow } from "@/lib/datasets";
import { EXPENSE_CATEGORIES, expenseSchema } from "@/lib/validation";
import { FarmerCell, num, str, today, txt, useCropOptions, useDay, useFinanceFilters, useMoney } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, ExpenseRow>();

export function ExpensesPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const day = useDay();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const filters = useFinanceFilters();
  const categories = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`finance.categories.${c}`) }));

  const columns: DataTableColumn<ExpenseRow>[] = [
    col.accessor("spent_on", { header: t("finance.fields.date"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span> }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("category", { header: t("finance.fields.category"), cell: (c) => <StatusBadge tone="neutral">{t(`finance.categories.${c.getValue()}`)}</StatusBadge> }),
    col.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{cropName(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{[c.row.original.farm_code, c.row.original.season].filter(Boolean).join(" · ")}</div>
        </div>
      ),
    }),
    col.accessor("description", { header: t("finance.fields.description"), cell: (c) => <span className="line-clamp-2 max-w-64 text-sm">{c.getValue()}</span> }),
    col.accessor("amount_tzs", { header: t("finance.fields.amount"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
  ];

  const fields: FieldSpec[] = [
    { name: "farmer_id", label: t("finance.fields.farmer"), type: "farmer", required: true, disabledWhenEditing: true },
    { name: "farm_id", label: t("finance.fields.farm"), type: "farm", farmerField: "farmer_id", allowNone: t("finance.wholeFarm") },
    { name: "spent_on", label: t("finance.fields.date"), type: "date", required: true, max: today(), span: "third" },
    { name: "category", label: t("finance.fields.category"), type: "select", options: categories, required: true, span: "third" },
    { name: "amount_tzs", label: t("finance.fields.amountTzs"), type: "number", required: true, span: "third" },
    { name: "crop", label: t("finance.fields.crop"), type: "select", options: crops, allowNone: t("finance.fromFarm"), span: "half" },
    { name: "season", label: t("finance.fields.season"), type: "text", hint: t("finance.seasonHint"), span: "half" },
    { name: "description", label: t("finance.fields.description"), type: "text", span: "full" },
    { name: "notes", label: t("finance.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];

  return (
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
      sortable={["spent_on", "farmer_name", "category", "amount_tzs"]}
      filters={[{ key: "category", label: t("finance.fields.category"), options: categories }, ...filters]}
      form={{
        fields,
        schema: expenseSchema,
        initialFarmer: (r) => (r.farmer_id ? { id: r.farmer_id, farmer_code: r.farmer_code ?? "", full_name: r.farmer_name ?? "", village_name: null } : null),
        toValues: (r) => ({
          farmer_id: r?.farmer_id ?? "",
          farm_id: r?.farm_id ?? "",
          crop: r?.crop ?? "",
          season: r?.season ?? "",
          spent_on: r?.spent_on ?? today(),
          category: r?.category ?? "seed",
          amount_tzs: str(r?.amount_tzs),
          description: r?.description ?? "",
          notes: r?.notes ?? "",
        }),
        toRow: (v) => ({
          farmer_id: v.farmer_id,
          farm_id: txt(v.farm_id),
          crop: txt(v.crop),
          season: txt(v.season),
          spent_on: v.spent_on,
          category: v.category,
          amount_tzs: num(v.amount_tzs),
          description: txt(v.description),
          notes: txt(v.notes),
        }),
      }}
    />
  );
}
