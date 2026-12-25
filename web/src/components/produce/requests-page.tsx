"use client";

import { useRouter } from "next/navigation";
import { PackageSearch } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type CrudForm, type Translate } from "@/components/shared/crud/crud-page";
import { RecordFormDialog, type FieldSpec, type FormValues } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { num, str, txt, useCropOptions, useDay, useMoney } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import { purchaseRequestsDataset, type PurchaseRequestRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { BUYER_TYPES, PRODUCE_GRADES, REQUEST_STATUSES, REQUEST_UNITS, purchaseRequestSchema } from "@/lib/validation";
import { requestTone, useKg } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, PurchaseRequestRow>();

/** The purchase request form, shared by the list and the request page. */
export function useRequestForm(): CrudForm<PurchaseRequestRow> {
  const t = useTranslations() as unknown as Translate;
  const crops = useCropOptions();
  const regions = useRegions();
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));
  const fields: FieldSpec[] = [
    { name: "crop", label: t("produce.fields.crop"), type: "select", options: crops, required: true, span: "third" },
    { name: "variety", label: t("produce.fields.variety"), type: "text", span: "third" },
    { name: "status", label: t("produce.fields.status"), type: "select", options: opts(REQUEST_STATUSES, "produce.requestStatuses"), required: true, span: "third" },
    { name: "quantity", label: t("produce.fields.quantity"), type: "number", required: true, span: "third" },
    { name: "unit", label: t("produce.fields.unit"), type: "select", options: opts(REQUEST_UNITS, "produce.units"), required: true, span: "third" },
    { name: "grade", label: t("produce.fields.quality"), type: "select", options: opts(PRODUCE_GRADES, "produce.grades"), allowNone: t("produce.anyGrade"), span: "third" },
    { name: "max_moisture_pct", label: t("produce.fields.maxMoisture"), type: "number", span: "third" },
    { name: "buyer_type", label: t("produce.fields.buyerType"), type: "select", options: opts(BUYER_TYPES, "produce.buyerTypes"), allowNone: t("common.notSet"), span: "third" },
    { name: "source_region_ids", label: t("produce.fields.sourcing"), type: "multi", options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })), hint: t("produce.sourcingHint"), span: "full" },
    { name: "delivery_location", label: t("produce.fields.deliveryLocation"), type: "text", span: "third" },
    { name: "delivery_from", label: t("produce.fields.deliveryFrom"), type: "date", span: "third" },
    { name: "delivery_to", label: t("produce.fields.deliveryTo"), type: "date", span: "third" },
    { name: "price_tzs_per_kg", label: t("produce.fields.pricePerKg"), type: "number", span: "third" },
    { name: "negotiable", label: t("produce.fields.negotiable"), type: "switch", span: "third" },
    { name: "notes", label: t("produce.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];
  return {
    wide: true,
    fields,
    schema: purchaseRequestSchema as unknown as z.ZodType<FormValues>,
    toValues: (r) => ({
      crop: r?.crop ?? "",
      variety: r?.variety ?? "",
      quantity: str(r?.quantity),
      unit: r?.unit ?? "mt",
      grade: r?.grade ?? "",
      max_moisture_pct: str(r?.max_moisture_pct),
      source_region_ids: (r?.source_region_ids ?? []).map(String),
      delivery_location: r?.delivery_location ?? "",
      delivery_from: r?.delivery_from ?? "",
      delivery_to: r?.delivery_to ?? "",
      price_tzs_per_kg: str(r?.price_tzs_per_kg),
      negotiable: r ? Boolean(r.negotiable) : true,
      buyer_type: r?.buyer_type ?? "",
      notes: r?.notes ?? "",
      status: r?.status ?? "open",
    }),
    toRow: (v, r) => ({
      crop: v.crop,
      variety: txt(v.variety),
      quantity: num(v.quantity),
      unit: v.unit,
      grade: txt(v.grade),
      max_moisture_pct: num(v.max_moisture_pct),
      source_region_ids: ((v.source_region_ids as string[]) ?? []).map(Number),
      delivery_location: txt(v.delivery_location),
      delivery_from: txt(v.delivery_from),
      delivery_to: txt(v.delivery_to),
      price_tzs_per_kg: num(v.price_tzs_per_kg),
      negotiable: Boolean(v.negotiable),
      buyer_type: txt(v.buyer_type),
      notes: txt(v.notes),
      status: v.status,
      // Set by the database; present only for the insert type.
      request_code: r?.request_code ?? "",
    }),
  };
}

/** A filled bar: matched against requested. */
export function MatchedBar({ matched, requested }: { matched: number; requested: number }) {
  const pct = requested > 0 ? Math.min(100, (matched / requested) * 100) : 0;
  return (
    <div className="h-1.5 w-full rounded-full bg-muted" role="img" aria-label={`${Math.round(pct)}%`}>
      <div className={pct >= 100 ? "h-1.5 rounded-full bg-success" : "h-1.5 rounded-full bg-primary"} style={{ width: `${Math.max(pct, matched > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

/** Purchase requests: buyers post and manage their own; staff see all (read only). */
export function RequestsPage({ side, mode = "list" }: { side: "buyer" | "staff"; mode?: "list" | "dialog" | "page" }) {
  const t = useTranslations() as unknown as Translate;
  const router = useRouter();
  const day = useDay();
  const kg = useKg();
  const money = useMoney();
  const crops = useCropOptions();
  const form = useRequestForm();
  const queryClient = useQueryClient();
  const base = side === "buyer" ? "/market/requests" : "/marketplace/purchase-requests";
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));

  if (mode !== "list") {
    return (
      <RecordFormDialog
        open
        onOpenChange={(o) => {
          if (o) return;
          if (mode === "dialog") router.back();
          else router.push(base);
        }}
        title={t("produce.request.addTitle")}
        description={t("produce.request.formDescription")}
        fields={form.fields}
        schema={form.schema}
        defaults={form.toValues(null)}
        editing={false}
        wide
        draftKey="purchase_requests.new"
        onSave={async (values) => {
          const { data, error } = await createClient().from("purchase_requests").insert(form.toRow(values, null) as never).select("id").single();
          if (error) return error.message;
          toast.success(t("produce.request.created"));
          void queryClient.invalidateQueries({ queryKey: ["list"] });
          router.replace(`${base}/${data.id}`);
        }}
      />
    );
  }

  const columns: DataTableColumn<PurchaseRequestRow>[] = [
    col.accessor("request_code", {
      header: t("produce.fields.code"),
      cell: (c) => (
        <div className="text-sm">
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{day(c.row.original.created_at)}</div>
        </div>
      ),
    }),
    ...(side === "staff" ? [col.accessor("buyer_name", { header: t("produce.fields.buyer"), cell: (c) => <span className="text-sm">{c.getValue()}</span> })] : []),
    col.accessor("crop_name_en", {
      header: t("produce.fields.crop"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{[c.getValue(), r.variety].filter(Boolean).join(" · ")}</div>
            <div className="text-xs text-muted-foreground">
              {[r.grade ? t(`produce.grades.${r.grade}`) : null, r.max_moisture_pct !== null ? t("produce.moistureMax", { pct: r.max_moisture_pct }) : null]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("quantity_kg", {
      header: t("produce.fields.matchedOfRequested"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="w-44 space-y-1 text-sm tabular-nums">
            <div className="whitespace-nowrap">
              {kg(r.matched_kg)} / {kg(c.getValue())}
            </div>
            <MatchedBar matched={Number(r.matched_kg)} requested={Number(c.getValue())} />
            <div className="text-xs text-muted-foreground">{t("produce.matchCount", { count: Number(r.match_count ?? 0) })}</div>
          </div>
        );
      },
    }),
    col.accessor("delivery_location", {
      header: t("produce.fields.delivery"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{c.getValue()}</div>
            <div className="text-xs text-muted-foreground">{[day(r.delivery_from), day(r.delivery_to)].filter(Boolean).join(" - ")}</div>
          </div>
        );
      },
    }),
    col.accessor("price_tzs_per_kg", {
      header: t("produce.fields.pricePerKg"),
      cell: (c) => <span className="text-sm whitespace-nowrap tabular-nums">{c.getValue() !== null ? money(c.getValue()) : t("produce.fields.negotiable")}</span>,
    }),
    col.accessor("status", {
      header: t("produce.fields.status"),
      cell: (c) => <StatusBadge tone={requestTone[c.getValue() ?? ""] ?? "neutral"}>{t(`produce.requestStatuses.${c.getValue()}`)}</StatusBadge>,
    }),
  ];

  return (
    <CrudPage
      title={side === "buyer" ? t("nav.myPurchaseRequests") : t("nav.buyerRequests")}
      prefix="produce.request"
      icon={PackageSearch}
      module="purchase_requests"
      table="purchase_requests"
      dataset={purchaseRequestsDataset}
      datasetKey="purchase-requests"
      columns={columns}
      sortable={["created_at", "quantity_kg"]}
      filters={[
        { key: "status", label: t("produce.fields.status"), options: opts(REQUEST_STATUSES, "produce.requestStatuses") },
        { key: "crop", label: t("produce.fields.crop"), options: crops },
      ]}
      form={side === "buyer" ? form : undefined}
      newRoute={side === "buyer"}
      canCreateOverride={side === "buyer" ? undefined : false}
      onRowClick={(r) => router.push(`${base}/${r.id}`)}
      onArchive={async (r) => (await createClient().from("purchase_requests").update({ status: "cancelled" }).eq("id", r.id ?? "")).error?.message}
    />
  );
}
