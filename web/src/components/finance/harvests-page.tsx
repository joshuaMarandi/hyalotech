"use client";

import { useState } from "react";
import { Banknote, Wheat } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import {
  RecordFormDialog,
  type FieldSpec,
  type FormValues,
} from "@/components/shared/crud/record-form-dialog";
import {
  dataTableFeatures,
  type DataTableColumn,
} from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames } from "@/hooks/use-reference";
import {
  harvestsDataset,
  salesDataset,
  type HarvestRow,
  type SaleRow,
} from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import {
  HARVEST_UNITS,
  harvestSchema,
  PAYMENT_METHODS,
  saleSchema,
} from "@/lib/validation";
import {
  FarmerCell,
  num,
  str,
  today,
  txt,
  useCropOptions,
  useDay,
  useFinanceFilters,
  useMoney,
} from "./shared";

const hcol = createColumnHelper<typeof dataTableFeatures, HarvestRow>();
const scol = createColumnHelper<typeof dataTableFeatures, SaleRow>();

/** Harvest batches and sales (FR-FIN-04), on two tabs. */
export function HarvestsPage({
  mode = "list",
}: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const day = useDay();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const filters = useFinanceFilters();
  const queryClient = useQueryClient();
  const canCreate = useCan("harvests", "create");
  const [tab, setTab] = useState<"harvests" | "sales">("harvests");
  const [saleFor, setSaleFor] = useState<HarvestRow | null>(null);
  const units = HARVEST_UNITS.map((u) => ({
    value: u,
    label: t(`finance.units.${u}`),
  }));
  const payments = PAYMENT_METHODS.map((p) => ({
    value: p,
    label: t(`finance.payments.${p}`),
  }));
  const qty = (v: number | null, unit: string | null) =>
    v === null
      ? ""
      : `${format.number(Number(v))} ${unit ? t(`finance.units.${unit}`) : ""}`;
  const farmerOf = (r: {
    farmer_id: string | null;
    farmer_code: string | null;
    farmer_name: string | null;
  }) =>
    r.farmer_id
      ? {
          id: r.farmer_id,
          farmer_code: r.farmer_code ?? "",
          full_name: r.farmer_name ?? "",
          village_name: null,
        }
      : null;

  const harvestColumns: DataTableColumn<HarvestRow>[] = [
    hcol.accessor("harvested_on", {
      header: t("finance.fields.date"),
      cell: (c) => (
        <span className="whitespace-nowrap tabular-nums">
          {day(c.getValue())}
        </span>
      ),
    }),
    hcol.accessor("farmer_name", {
      header: t("finance.fields.farmer"),
      cell: (c) => (
        <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} />
      ),
    }),
    hcol.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{cropName(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">
            {[c.row.original.farm_code, c.row.original.season]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      ),
    }),
    hcol.accessor("quantity", {
      header: t("finance.fields.quantity"),
      cell: (c) => (
        <span className="tabular-nums">
          {qty(c.getValue(), c.row.original.unit)}
        </span>
      ),
    }),
    hcol.accessor("sold_quantity", {
      header: t("finance.fields.sold"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div>{qty(c.getValue(), c.row.original.unit)}</div>
          <div className="text-xs text-muted-foreground">
            {Number(c.row.original.sold_amount_tzs)
              ? money(c.row.original.sold_amount_tzs)
              : ""}
          </div>
        </div>
      ),
    }),
  ];

  const saleColumns: DataTableColumn<SaleRow>[] = [
    scol.accessor("sold_on", {
      header: t("finance.fields.date"),
      cell: (c) => (
        <span className="whitespace-nowrap tabular-nums">
          {day(c.getValue())}
        </span>
      ),
    }),
    scol.accessor("farmer_name", {
      header: t("finance.fields.farmer"),
      cell: (c) => (
        <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} />
      ),
    }),
    scol.accessor("crop", {
      header: t("finance.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{cropName(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">
            {[c.row.original.farm_code, c.row.original.season]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      ),
    }),
    scol.accessor("quantity", {
      header: t("finance.fields.quantity"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div>{qty(c.getValue(), c.row.original.unit)}</div>
          <div className="text-xs text-muted-foreground">
            {t("finance.each", { price: money(c.row.original.unit_price_tzs) })}
          </div>
        </div>
      ),
    }),
    scol.accessor("buyer", {
      header: t("finance.fields.buyer"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">
            {c.row.original.payment_method
              ? t(`finance.payments.${c.row.original.payment_method}`)
              : ""}
          </div>
        </div>
      ),
    }),
    scol.accessor("amount_tzs", {
      header: t("finance.fields.amount"),
      cell: (c) => (
        <span className="whitespace-nowrap font-medium tabular-nums">
          {money(c.getValue())}
        </span>
      ),
    }),
  ];

  const harvestFields: FieldSpec[] = [
    {
      name: "farmer_id",
      label: t("finance.fields.farmer"),
      type: "farmer",
      required: true,
      disabledWhenEditing: true,
    },
    {
      name: "farm_id",
      label: t("finance.fields.farm"),
      type: "farm",
      farmerField: "farmer_id",
      required: true,
    },
    {
      name: "harvested_on",
      label: t("finance.fields.date"),
      type: "date",
      required: true,
      max: today(),
      span: "third",
    },
    {
      name: "quantity",
      label: t("finance.fields.quantity"),
      type: "number",
      required: true,
      span: "third",
    },
    {
      name: "unit",
      label: t("finance.fields.unit"),
      type: "select",
      options: units,
      required: true,
      span: "third",
    },
    {
      name: "crop",
      label: t("finance.fields.crop"),
      type: "select",
      options: crops,
      allowNone: t("finance.fromFarm"),
      span: "third",
    },
    {
      name: "season",
      label: t("finance.fields.season"),
      type: "text",
      hint: t("finance.seasonHint"),
      span: "third",
    },
    {
      name: "grade",
      label: t("finance.fields.grade"),
      type: "text",
      span: "third",
    },
    {
      name: "notes",
      label: t("finance.fields.notes"),
      type: "textarea",
      rows: 2,
      span: "full",
    },
  ];

  const saleFields = (fromHarvest: boolean): FieldSpec[] => [
    ...(fromHarvest
      ? []
      : ([
          {
            name: "farmer_id",
            label: t("finance.fields.farmer"),
            type: "farmer",
            required: true,
            disabledWhenEditing: true,
          },
          {
            name: "farm_id",
            label: t("finance.fields.farm"),
            type: "farm",
            farmerField: "farmer_id",
            allowNone: t("finance.wholeFarm"),
          },
        ] as FieldSpec[])),
    {
      name: "sold_on",
      label: t("finance.fields.date"),
      type: "date",
      required: true,
      max: today(),
      span: "third",
    },
    {
      name: "quantity",
      label: t("finance.fields.quantity"),
      type: "number",
      required: true,
      span: "third",
    },
    {
      name: "unit",
      label: t("finance.fields.unit"),
      type: "select",
      options: units,
      required: true,
      span: "third",
    },
    {
      name: "unit_price_tzs",
      label: t("finance.fields.unitPriceTzs"),
      type: "number",
      required: true,
      span: "third",
    },
    {
      name: "buyer",
      label: t("finance.fields.buyer"),
      type: "text",
      span: "third",
    },
    {
      name: "payment_method",
      label: t("finance.fields.paymentMethod"),
      type: "select",
      options: payments,
      allowNone: t("finance.notSet"),
      span: "third",
    },
    ...(fromHarvest
      ? []
      : ([
          {
            name: "crop",
            label: t("finance.fields.crop"),
            type: "select",
            options: crops,
            allowNone: t("finance.fromFarm"),
            span: "half",
          },
          {
            name: "season",
            label: t("finance.fields.season"),
            type: "text",
            hint: t("finance.seasonHint"),
            span: "half",
          },
        ] as FieldSpec[])),
    {
      name: "notes",
      label: t("finance.fields.notes"),
      type: "textarea",
      rows: 2,
      span: "full",
    },
  ];

  const saleValues = (
    r: SaleRow | null,
    h?: HarvestRow | null,
  ): FormValues => ({
    farmer_id: r?.farmer_id ?? h?.farmer_id ?? "",
    farm_id: r?.farm_id ?? h?.farm_id ?? "",
    crop: r?.crop ?? h?.crop ?? "",
    season: r?.season ?? h?.season ?? "",
    sold_on: r?.sold_on ?? today(),
    quantity: str(r?.quantity),
    unit: r?.unit ?? h?.unit ?? "kg",
    unit_price_tzs: str(r?.unit_price_tzs),
    buyer: r?.buyer ?? "",
    payment_method: r?.payment_method ?? "",
    notes: r?.notes ?? "",
  });
  const saleRow = (v: FormValues, harvestId: string | null) => ({
    farmer_id: v.farmer_id,
    farm_id: txt(v.farm_id),
    harvest_id: harvestId,
    crop: txt(v.crop),
    season: txt(v.season),
    sold_on: v.sold_on,
    quantity: num(v.quantity),
    unit: v.unit,
    unit_price_tzs: num(v.unit_price_tzs),
    buyer: txt(v.buyer),
    payment_method: txt(v.payment_method),
    notes: txt(v.notes),
  });

  const tabs = (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as "harvests" | "sales")}
      className="mb-4"
    >
      <TabsList>
        <TabsTrigger value="harvests">{t("finance.harvests.tab")}</TabsTrigger>
        <TabsTrigger value="sales">{t("finance.sales.tab")}</TabsTrigger>
      </TabsList>
    </Tabs>
  );

  return (
    <>
      {mode === "list" ? tabs : null}
      {tab === "harvests" || mode !== "list" ? (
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
          columns={harvestColumns}
          sortable={["harvested_on", "farmer_name", "quantity"]}
          filters={filters}
          rowActions={(r) =>
            canCreate ? (
              <DropdownMenuItem onSelect={() => setSaleFor(r)}>
                <Banknote aria-hidden />
                {t("finance.sales.recordFromHarvest")}
              </DropdownMenuItem>
            ) : null
          }
          form={{
            fields: harvestFields,
            schema: harvestSchema,
            initialFarmer: farmerOf,
            toValues: (r) => ({
              farmer_id: r?.farmer_id ?? "",
              farm_id: r?.farm_id ?? "",
              crop: r?.crop ?? "",
              season: r?.season ?? "",
              harvested_on: r?.harvested_on ?? today(),
              quantity: str(r?.quantity),
              unit: r?.unit ?? "kg",
              grade: r?.grade ?? "",
              notes: r?.notes ?? "",
            }),
            toRow: (v) => ({
              farmer_id: v.farmer_id,
              farm_id: v.farm_id,
              crop: txt(v.crop),
              season: txt(v.season),
              harvested_on: v.harvested_on,
              quantity: num(v.quantity),
              unit: v.unit,
              grade: txt(v.grade),
              notes: txt(v.notes),
            }),
          }}
        />
      ) : (
        <CrudPage
          title={t("finance.sales.title")}
          prefix="finance.sales"
          icon={Banknote}
          module="harvests"
          table="harvest_sales"
          dataset={salesDataset}
          datasetKey="harvest-sales"
          columns={saleColumns}
          sortable={["sold_on", "farmer_name", "amount_tzs"]}
          filters={filters}
          form={{
            fields: saleFields(false),
            schema: saleSchema,
            initialFarmer: farmerOf,
            toValues: (r) => saleValues(r),
            toRow: (v, r) => saleRow(v, r?.harvest_id ?? null),
          }}
        />
      )}
      <RecordFormDialog
        open={saleFor !== null}
        onOpenChange={(o) => !o && setSaleFor(null)}
        title={t("finance.sales.addTitle")}
        description={
          saleFor
            ? t("finance.sales.fromHarvest", {
                farm: saleFor.farm_code ?? "",
                date: day(saleFor.harvested_on),
              })
            : ""
        }
        fields={saleFields(true)}
        schema={saleSchema}
        defaults={saleValues(null, saleFor)}
        editing={false}
        onSave={async (v) => {
          const { error } = await createClient()
            .from("harvest_sales")
            .insert(saleRow(v, saleFor?.id ?? null) as never);
          if (error) return error.message;
          toast.success(t("finance.sales.created"));
          await queryClient.invalidateQueries({ queryKey: ["list"] });
        }}
      />
    </>
  );
}
