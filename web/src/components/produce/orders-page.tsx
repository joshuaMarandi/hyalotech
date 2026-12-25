"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Handshake } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { FarmerCell, useCropOptions, useDay, useMoney } from "@/components/finance/shared";
import { useCan } from "@/components/providers/session-provider";
import { produceOrdersDataset, type ProduceOrderRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { PRODUCE_ORDER_STATUSES } from "@/lib/validation";
import { orderTone, useKg } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, ProduceOrderRow>();

type Next = "confirmed" | "declined" | "in_transit" | "delivered" | "completed" | "cancelled";

/** What each side may do next with an order (the database enforces the same rules). */
function nextSteps(status: string | null, side: "farmer" | "buyer"): Next[] {
  if (side === "buyer") {
    if (status === "pending" || status === "confirmed") return ["cancelled"];
    if (status === "delivered") return ["completed"];
    return [];
  }
  if (status === "pending") return ["confirmed", "declined"];
  if (status === "confirmed") return ["in_transit", "delivered"];
  if (status === "in_transit") return ["delivered"];
  return [];
}

/** Produce orders. Farmer side confirms and delivers; the buyer confirms receipt, which records the sale. */
export function ProduceOrdersPage({ side, embedded = false }: { side: "farmer" | "buyer"; embedded?: boolean }) {
  const t = useTranslations() as unknown as Translate;
  const day = useDay();
  const kg = useKg();
  const money = useMoney();
  const crops = useCropOptions();
  const canEdit = useCan("produce_orders", "edit");
  const [step, setStep] = useState<{ row: ProduceOrderRow; next: Next } | null>(null);
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));

  const columns: DataTableColumn<ProduceOrderRow>[] = [
    col.accessor("order_code", {
      header: t("produce.fields.code"),
      cell: (c) => (
        <div className="text-sm">
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{day(c.row.original.created_at)}</div>
        </div>
      ),
    }),
    col.accessor("crop_name_en", {
      header: t("produce.fields.crop"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">{c.row.original.listing_code}</div>
        </div>
      ),
    }),
    side === "farmer"
      ? col.accessor("buyer_name", { header: t("produce.fields.buyer"), cell: (c) => <span className="text-sm">{c.getValue()}</span> })
      : col.accessor("farmer_name", {
          header: t("produce.fields.supplier"),
          cell: (c) => (
            <div className="text-sm">
              <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} />
              {c.row.original.farmer_phone ? <div className="text-xs font-medium">{c.row.original.farmer_phone}</div> : null}
            </div>
          ),
        }),
    col.accessor("quantity_kg", {
      header: t("produce.fields.quantityKg"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div className="whitespace-nowrap">{kg(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{t("produce.perKg", { price: money(c.row.original.price_tzs_per_kg) })}</div>
        </div>
      ),
    }),
    col.accessor("total_tzs", { header: t("produce.fields.total"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{money(c.getValue())}</span> }),
    col.accessor("delivery_location", {
      header: t("produce.fields.delivery"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{day(c.row.original.delivery_date)}</div>
        </div>
      ),
    }),
    col.accessor("status", {
      header: t("produce.fields.status"),
      cell: (c) => (
        <div className="space-y-1">
          <StatusBadge tone={orderTone[c.getValue() ?? ""] ?? "neutral"}>{t(`produce.orderStatuses.${c.getValue()}`)}</StatusBadge>
          {c.row.original.status_note ? <div className="max-w-48 truncate text-xs text-muted-foreground">{c.row.original.status_note}</div> : null}
        </div>
      ),
    }),
  ];

  return (
    <>
      <CrudPage
        embedded={embedded}
        title={side === "buyer" ? t("nav.myOrders") : t("nav.produceOrders")}
        prefix="produce.order"
        icon={Handshake}
        module="produce_orders"
        table="produce_orders"
        dataset={produceOrdersDataset}
        datasetKey="produce-orders"
        columns={columns}
        sortable={["created_at", "total_tzs", "quantity_kg", "status"]}
        noArchive
        filters={[
          { key: "status", label: t("produce.fields.status"), options: opts(PRODUCE_ORDER_STATUSES, "produce.orderStatuses") },
          { key: "crop", label: t("produce.fields.crop"), options: crops },
        ]}
        rowActions={(r) => {
          const steps = side === "buyer" || canEdit ? nextSteps(r.status, side) : [];
          return steps.length ? (
            <>
              {steps.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => setStep({ row: r, next: s })}>
                  <ArrowRight aria-hidden />
                  {t(`produce.order.to.${s}`)}
                </DropdownMenuItem>
              ))}
            </>
          ) : null;
        }}
      />
      {step ? <StepDialog key={`${step.row.id}-${step.next}`} row={step.row} next={step.next} onClose={() => setStep(null)} /> : null}
    </>
  );
}

function StepDialog({ row, next, onClose }: { row: ProduceOrderRow; next: Next; onClose: () => void }) {
  const t = useTranslations("produce.order");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const { error } = await createClient().rpc("set_produce_order_status", { p_order: row.id ?? "", p_status: next, p_note: note.trim() || undefined });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("updated"));
      void queryClient.invalidateQueries({ queryKey: ["list"] });
      void queryClient.invalidateQueries({ queryKey: ["buyer-dashboard"] });
      onClose();
    });
  const danger = next === "declined" || next === "cancelled";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(`to.${next}`)}</DialogTitle>
          <DialogDescription>{t(`explain.${next}`, { code: row.order_code ?? "" })}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="order_note">{t("note")}</FieldLabel>
          <Textarea id="order_note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={save} disabled={pending} variant={danger ? "destructive" : "default"}>
            {pending ? tc("saving") : t(`to.${next}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
