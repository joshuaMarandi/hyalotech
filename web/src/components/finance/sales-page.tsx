"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCropNames } from "@/hooks/use-reference";
import { salesDataset, type SaleRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { PAYMENT_METHODS, SALE_PAYMENT_STATUSES, SALE_POINTS, SALE_TYPES } from "@/lib/validation";
import { SaleFormDialog } from "./sale-form-dialog";
import { FarmerCell, useDay, useFinanceFilters, useMoney } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, SaleRow>();
const paymentTone: Record<string, StatusTone> = { paid: "success", partial: "warning", unpaid: "danger" };

/** Sales of harvests. Each sale is taken from the farmer's harvest batches. */
export function SalesPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const router = useRouter();
  const format = useFormatter();
  const money = useMoney();
  const day = useDay();
  const cropName = useCropNames();
  const filters = useFinanceFilters();
  const [dialog, setDialog] = useState<{ open: boolean; row: SaleRow | null }>({ open: false, row: null });

  if (mode !== "list") {
    return (
      <SaleFormDialog
        open
        sale={null}
        onOpenChange={(o) => {
          if (o) return;
          if (mode === "dialog") router.back();
          else router.push("/farm-management/finance/sales");
        }}
      />
    );
  }

  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));

  const columns: DataTableColumn<SaleRow>[] = [
    col.accessor("sold_on", { header: t("finance.fields.date"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span> }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("buyer", {
      header: t("finance.fields.buyer"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{c.getValue()}</div>
            <div className="text-xs text-muted-foreground">
              {[r.sale_point ? t(`finance.salePoints.${r.sale_point}`) : null, r.market, r.sale_type ? t(`finance.saleTypes.${r.sale_type}`) : null].filter(Boolean).join(" · ")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{[cropName(c.getValue()), r.variety].filter(Boolean).join(" · ")}</div>
            <div className="text-xs text-muted-foreground">
              {r.batch_count ? t("finance.sales.fromBatches", { count: r.batch_count }) : t("finance.sales.notFromStock")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("quantity", {
      header: t("finance.fields.quantitySold"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div className="whitespace-nowrap">{`${format.number(Number(c.getValue()))} ${t(`finance.units.${c.row.original.unit}`)}`}</div>
          <div className="text-xs text-muted-foreground">{t("finance.each", { price: money(c.row.original.unit_price_tzs) })}</div>
        </div>
      ),
    }),
    col.accessor("amount_tzs", { header: t("finance.fields.totalValue"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("payment_status", {
      header: t("finance.fields.paymentStatus"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="space-y-1 text-sm">
            <StatusBadge tone={paymentTone[c.getValue() ?? ""] ?? "neutral"}>{t(`finance.paymentStatuses.${c.getValue()}`)}</StatusBadge>
            {Number(r.amount_owed_tzs) > 0 ? <div className="text-xs text-muted-foreground">{t("finance.sales.owed", { amount: money(r.amount_owed_tzs) })}</div> : null}
          </div>
        );
      },
    }),
  ];

  return (
    <>
      <CrudPage
        mode={mode}
        newRoute
        title={t("nav.sales")}
        prefix="finance.sales"
        icon={Banknote}
        module="harvests"
        table="harvest_sales"
        dataset={salesDataset}
        datasetKey="harvest-sales"
        columns={columns}
        sortable={["sold_on", "farmer_name", "amount_tzs"]}
        filters={[
          { key: "paymentStatus", label: t("finance.fields.paymentStatus"), options: opts(SALE_PAYMENT_STATUSES, "finance.paymentStatuses") },
          { key: "payment", label: t("finance.fields.paymentMethod"), options: opts(PAYMENT_METHODS, "finance.payments") },
          { key: "salePoint", label: t("finance.fields.salePoint"), options: opts(SALE_POINTS, "finance.salePoints") },
          { key: "saleType", label: t("finance.fields.saleType"), options: opts(SALE_TYPES, "finance.saleTypes") },
          ...filters,
        ]}
        customForm={{ onAdd: () => setDialog({ open: true, row: null }), onEdit: (row) => setDialog({ open: true, row }) }}
        onArchive={async (r) => (await createClient().rpc("cancel_harvest_sale", { p_sale: r.id ?? "" })).error?.message}
      />
      <SaleFormDialog open={dialog.open} sale={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
    </>
  );
}
