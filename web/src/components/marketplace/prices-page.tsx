"use client";

import { Tags } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { num, str, today, txt, useDay, useMoney } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import { pricesDataset, type PriceRow } from "@/lib/datasets";
import { PACK_UNITS, PRICE_KINDS, priceSchema } from "@/lib/validation";

const col = createColumnHelper<typeof dataTableFeatures, PriceRow>();

/** Reference prices for inputs, with the dates they apply (FR-FIN-07). */
export function PricesPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const day = useDay();
  const regions = useRegions();
  const kinds = PRICE_KINDS.map((k) => ({ value: k, label: t(`prices.kinds.${k}`) }));
  const units = PACK_UNITS.map((u) => ({ value: u, label: t(`prices.units.${u}`) }));
  const regionOptions = (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }));

  const columns: DataTableColumn<PriceRow>[] = [
    col.accessor("name", {
      header: t("prices.fields.name"),
      cell: (c) => (
        <div>
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{t(`prices.kinds.${c.row.original.kind}`)}</div>
        </div>
      ),
    }),
    col.accessor("pack_size", {
      header: t("prices.fields.pack"),
      cell: (c) => <span className="tabular-nums">{`${format.number(Number(c.getValue()))} ${t(`prices.units.${c.row.original.pack_unit}`)}`}</span>,
    }),
    col.accessor("price_tzs", { header: t("prices.fields.price"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("price_per_unit_tzs", {
      header: t("prices.fields.perUnit"),
      cell: (c) => (
        <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
          {format.number(Number(c.getValue()), { maximumFractionDigits: 0 })} / {t(`prices.units.${c.row.original.pack_unit}`)}
        </span>
      ),
    }),
    col.accessor("region_name", { header: t("prices.fields.region"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">{t("prices.national")}</span> }),
    col.accessor("effective_from", {
      header: t("prices.fields.effective"),
      cell: (c) => (
        <div className="whitespace-nowrap text-sm">
          <div className="tabular-nums">{c.row.original.effective_to ? `${day(c.getValue())} - ${day(c.row.original.effective_to)}` : t("prices.since", { date: day(c.getValue()) })}</div>
          {c.row.original.is_current ? <StatusBadge tone="success">{t("prices.current")}</StatusBadge> : null}
        </div>
      ),
    }),
    col.accessor("source", { header: t("prices.fields.source"), cell: (c) => <span className="text-sm">{c.getValue()}</span> }),
  ];

  const fields: FieldSpec[] = [
    { name: "kind", label: t("prices.fields.kind"), type: "select", options: kinds, required: true },
    { name: "name", label: t("prices.fields.name"), type: "text", required: true, placeholder: t("prices.namePlaceholder") },
    { name: "pack_size", label: t("prices.fields.packSize"), type: "number", required: true, span: "third" },
    { name: "pack_unit", label: t("prices.fields.packUnit"), type: "select", options: units, required: true, span: "third" },
    { name: "price_tzs", label: t("prices.fields.priceTzs"), type: "number", required: true, span: "third" },
    { name: "region_id", label: t("prices.fields.region"), type: "select", options: regionOptions, allowNone: t("prices.national"), hint: t("prices.regionHint"), span: "full" },
    { name: "effective_from", label: t("prices.fields.from"), type: "date", required: true },
    { name: "effective_to", label: t("prices.fields.to"), type: "date" },
    { name: "source", label: t("prices.fields.source"), type: "text", placeholder: t("prices.sourcePlaceholder"), span: "full" },
    { name: "notes", label: t("prices.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];

  return (
    <CrudPage
      mode={mode}
      newRoute
      title={t("nav.priceReferences")}
      prefix="prices"
      icon={Tags}
      module="price_references"
      table="price_references"
      dataset={pricesDataset}
      datasetKey="price-references"
      columns={columns}
      sortable={["name", "price_tzs", "price_per_unit_tzs", "effective_from"]}
      initial={{ filters: { current: "yes" } }}
      filters={[
        { key: "current", label: t("prices.fields.validity"), options: [{ value: "yes", label: t("prices.current") }, { value: "no", label: t("prices.notCurrent") }] },
        { key: "kind", label: t("prices.fields.kind"), options: kinds },
        { key: "region", label: t("prices.fields.region"), options: [{ value: "national", label: t("prices.national") }, ...regionOptions] },
      ]}
      form={{
        fields,
        schema: priceSchema,
        toValues: (r) => ({
          kind: r?.kind ?? "fertilizer",
          name: r?.name ?? "",
          pack_size: str(r?.pack_size ?? 50),
          pack_unit: r?.pack_unit ?? "kg",
          price_tzs: str(r?.price_tzs),
          region_id: r?.region_id ? String(r.region_id) : "",
          effective_from: r?.effective_from ?? today(),
          effective_to: r?.effective_to ?? "",
          source: r?.source ?? "",
          notes: r?.notes ?? "",
        }),
        toRow: (v) => ({
          kind: v.kind,
          name: txt(v.name),
          pack_size: num(v.pack_size),
          pack_unit: v.pack_unit,
          price_tzs: num(v.price_tzs),
          region_id: num(v.region_id),
          effective_from: v.effective_from,
          effective_to: txt(v.effective_to),
          source: txt(v.source),
          notes: txt(v.notes),
        }),
      }}
    />
  );
}
