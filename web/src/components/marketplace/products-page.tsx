"use client";

import { useState } from "react";
import { Package, ShoppingCart } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { num, str, txt, useMoney } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import { dealerProductsDataset, type ProductRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { PACK_UNITS, PRODUCT_CATEGORIES, dealerProductSchema } from "@/lib/validation";
import { PlaceOrderDialog } from "./place-order-dialog";

const col = createColumnHelper<typeof dataTableFeatures, ProductRow>();

/** Shops the user can see, for product forms and filters. */
export function useDealerOptions() {
  return useQuery({
    queryKey: ["dealer-options"],
    queryFn: async () => {
      const { data, error } = await createClient().from("agro_dealers").select("id, business_name, status").is("deleted_at", null).order("business_name");
      if (error) throw error;
      return data.map((d) => ({ value: d.id, label: d.business_name, active: d.status === "active" }));
    },
  });
}

/** The dealers' catalogue (FR-FIN-08). Farmers order from here. */
export function ProductsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const regions = useRegions();
  const dealers = useDealerOptions();
  const canOrder = useCan("orders", "create");
  const [order, setOrder] = useState<ProductRow | null>(null);
  const categories = PRODUCT_CATEGORIES.map((c) => ({ value: c, label: t(`products.categories.${c}`) }));
  const units = PACK_UNITS.map((u) => ({ value: u, label: t(`prices.units.${u}`) }));

  const columns: DataTableColumn<ProductRow>[] = [
    col.accessor("name", {
      header: t("products.fields.name"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{t(`products.categories.${c.row.original.category}`)}</div>
        </div>
      ),
    }),
    col.accessor("dealer_name", {
      header: t("products.fields.dealer"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.region_name}</div>
        </div>
      ),
    }),
    col.accessor("pack_size", {
      header: t("products.fields.pack"),
      cell: (c) => (c.getValue() ? <span className="tabular-nums">{`${format.number(Number(c.getValue()))} ${t(`prices.units.${c.row.original.pack_unit}`)}`}</span> : null),
    }),
    col.accessor("price_tzs", { header: t("products.fields.price"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("in_stock", {
      header: t("products.fields.stock"),
      cell: (c) => <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("products.inStock") : t("products.outOfStock")}</StatusBadge>,
    }),
  ];

  const fields: FieldSpec[] = [
    { name: "dealer_id", label: t("products.fields.dealer"), type: "select", options: dealers.data ?? [], required: true, disabledWhenEditing: true, span: "full" },
    { name: "name", label: t("products.fields.name"), type: "text", required: true },
    { name: "category", label: t("products.fields.category"), type: "select", options: categories, required: true },
    { name: "pack_size", label: t("products.fields.packSize"), type: "number", span: "third" },
    { name: "pack_unit", label: t("products.fields.packUnit"), type: "select", options: units, allowNone: t("finance.notSet"), span: "third" },
    { name: "price_tzs", label: t("products.fields.priceTzs"), type: "number", required: true, span: "third" },
    { name: "in_stock", label: t("products.inStock"), type: "switch", span: "full" },
    { name: "description", label: t("products.fields.description"), type: "textarea", rows: 3, span: "full" },
  ];

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.products")}
        prefix="products"
        icon={Package}
        module="dealer_products"
        table="dealer_products"
        dataset={dealerProductsDataset}
        datasetKey="dealer-products"
        columns={columns}
        sortable={["name", "dealer_name", "price_tzs"]}
        filters={[
          { key: "category", label: t("products.fields.category"), options: categories },
          { key: "dealer", label: t("products.fields.dealer"), options: dealers.data ?? [] },
          { key: "region", label: t("geo.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
          { key: "stock", label: t("products.fields.stock"), options: [{ value: "yes", label: t("products.inStock") }, { value: "no", label: t("products.outOfStock") }] },
        ]}
        rowActions={(r) =>
          canOrder && r.in_stock && r.dealer_status === "active" ? (
            <DropdownMenuItem onSelect={() => setOrder(r)}>
              <ShoppingCart aria-hidden />
              {t("orders.orderThis")}
            </DropdownMenuItem>
          ) : null
        }
        form={{
          fields,
          schema: dealerProductSchema,
          toValues: (r) => ({
            dealer_id: r?.dealer_id ?? (dealers.data?.length === 1 ? dealers.data[0].value : ""),
            name: r?.name ?? "",
            category: r?.category ?? "fertilizer",
            pack_size: str(r?.pack_size),
            pack_unit: r?.pack_unit ?? "",
            price_tzs: str(r?.price_tzs),
            in_stock: r ? Boolean(r.in_stock) : true,
            description: r?.description ?? "",
          }),
          toRow: (v) => ({
            dealer_id: v.dealer_id,
            name: txt(v.name),
            category: v.category,
            pack_size: num(v.pack_size),
            pack_unit: txt(v.pack_unit),
            price_tzs: num(v.price_tzs),
            in_stock: Boolean(v.in_stock),
            description: txt(v.description),
          }),
        }}
      />
      <PlaceOrderDialog
        open={order !== null}
        onOpenChange={(o) => !o && setOrder(null)}
        dealerId={order?.dealer_id ?? null}
        productId={order?.id ?? null}
      />
    </>
  );
}
