"use client";

import { useState, useTransition } from "react";
import { Plus, ShoppingCart } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import type { Translate } from "@/components/shared/crud/crud-page";
import { FarmerCell, useMoney } from "@/components/finance/shared";
import { ordersDataset, type OrderRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ORDER_PAYMENT_STATUSES, ORDER_STATUSES } from "@/lib/validation";
import { useDealerOptions } from "./products-page";
import { PlaceOrderDialog } from "./place-order-dialog";

const col = createColumnHelper<typeof dataTableFeatures, OrderRow>();
const statusTone: Record<string, StatusTone> = {
  placed: "warning",
  accepted: "info",
  prepared: "info",
  completed: "success",
  rejected: "danger",
  cancelled: "neutral",
};
const payTone: Record<string, StatusTone> = { unpaid: "warning", partial: "info", paid: "success" };
const NEXT: Record<string, string[]> = { placed: ["accepted", "rejected"], accepted: ["prepared"], prepared: ["completed"] };
const STEPS = ["placed", "accepted", "prepared", "completed"] as const;

/** Orders from farmers to dealers (FR-FIN-08). */
export function OrdersPage() {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const dealers = useDealerOptions();
  const canCreate = useCan("orders", "create");
  const { state, update, setFilter, reset } = useListState(ordersDataset as never, { filters: { status: "open" } });
  const query = useList(ordersDataset, state);
  const [placing, setPlacing] = useState(false);
  const [open, setOpen] = useState<OrderRow | null>(null);
  const statuses = ORDER_STATUSES.map((s) => ({ value: s, label: t(`orders.statuses.${s}`) }));

  const columns: DataTableColumn<OrderRow>[] = [
    col.accessor("order_code", {
      header: t("orders.fields.code"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.placed_at ? format.dateTime(new Date(c.row.original.placed_at), { dateStyle: "medium" }) : ""}</div>
        </div>
      ),
    }),
    col.accessor("farmer_name", { header: t("orders.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("dealer_name", { header: t("orders.fields.dealer"), cell: (c) => <span className="text-sm">{c.getValue()}</span> }),
    col.accessor("total_tzs", {
      header: t("orders.fields.total"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div className="font-medium">{money(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{t("orders.itemCount", { count: c.row.original.item_count ?? 0 })}</div>
        </div>
      ),
    }),
    col.accessor("status", { header: t("orders.fields.status"), cell: (c) => <StatusBadge tone={statusTone[c.getValue() ?? ""] ?? "neutral"}>{t(`orders.statuses.${c.getValue()}`)}</StatusBadge> }),
    col.accessor("payment_status", {
      header: t("orders.fields.payment"),
      cell: (c) => (
        <div className="text-sm">
          <StatusBadge tone={payTone[c.getValue() ?? ""] ?? "neutral"}>{t(`orders.paymentStatuses.${c.getValue()}`)}</StatusBadge>
          <div className="text-xs text-muted-foreground">{t(`finance.payments.${c.row.original.payment_method}`)}</div>
        </div>
      ),
    }),
  ];

  const filtered = Boolean(state.q) || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.orders")}
        description={t("orders.description")}
        actions={
          <>
            {canCreate ? (
              <Button onClick={() => setPlacing(true)}>
                <Plus aria-hidden />
                {t("orders.place")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="orders"
        toolbar={<ExportMenu dataset="orders" module="orders" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["placed_at", "farmer_name", "dealer_name", "total_tzs", "status"]}
        searchPlaceholder={t("orders.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={setOpen}
        filters={
          <>
            <FilterSelect
              label={t("orders.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={[{ value: "open", label: t("orders.open") }, ...statuses]}
            />
            <FilterSelect
              label={t("orders.fields.payment")}
              value={state.filters.payment}
              onChange={(v) => setFilter("payment", v)}
              options={ORDER_PAYMENT_STATUSES.map((s) => ({ value: s, label: t(`orders.paymentStatuses.${s}`) }))}
            />
            {(dealers.data?.length ?? 0) > 1 ? (
              <FilterSelect label={t("orders.fields.dealer")} value={state.filters.dealer} onChange={(v) => setFilter("dealer", v)} options={dealers.data ?? []} />
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: ShoppingCart,
          title: filtered ? t("table.noMatches") : t("orders.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("orders.emptyDescription"),
        }}
      />
      <PlaceOrderDialog open={placing} onOpenChange={setPlacing} />
      <OrderDialog order={open} onClose={() => setOpen(null)} />
    </>
  );
}

function OrderDialog({ order, onClose }: { order: OrderRow | null; onClose: () => void }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const queryClient = useQueryClient();
  const canEdit = useCan("orders", "edit");
  const canCreate = useCan("orders", "create");
  const [pending, startTransition] = useTransition();
  const [cancel, setCancel] = useState(false);
  const [payment, setPayment] = useState("");
  const [note, setNote] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  if (order && loadedFor !== order.id) {
    setLoadedFor(order.id);
    setPayment(order.payment_status ?? "unpaid");
    setNote(order.dealer_notes ?? "");
  } else if (!order && loadedFor) {
    setLoadedFor(null);
  }

  const items = useQuery({
    queryKey: ["order-items", order?.id],
    enabled: Boolean(order?.id),
    queryFn: async () => {
      const { data, error } = await createClient().from("order_items").select("id, name, pack_size, pack_unit, quantity, unit_price_tzs, line_total_tzs").eq("order_id", order!.id!);
      if (error) throw error;
      return data;
    },
  });

  // The dealer side (shop owner or an administrator) moves the order on.
  const dealerSide = canEdit;
  const open = order ? ["placed", "accepted", "prepared"].includes(order.status ?? "") : false;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const save = (patch: { status?: string }) =>
    startTransition(async () => {
      const { error } = await createClient()
        .from("orders")
        .update({ ...patch, payment_status: payment, dealer_notes: note.trim() || null })
        .eq("id", order!.id!);
      if (error) return void toast.error(error.message);
      toast.success(patch.status ? t("orders.movedTo", { status: t(`orders.statuses.${patch.status}`) }) : t("orders.saved"));
      await refresh();
      onClose();
    });

  const doCancel = () =>
    startTransition(async () => {
      const { error } = await createClient().rpc("cancel_order", { p_order_id: order!.id! });
      if (error) return void toast.error(error.message);
      toast.success(t("orders.cancelled"));
      setCancel(false);
      await refresh();
      onClose();
    });

  const when = (v: string | null | undefined) => (v ? format.dateTime(new Date(v), { dateStyle: "medium", timeStyle: "short" }) : "");
  const stepAt: Record<string, string | null | undefined> = {
    placed: order?.placed_at,
    accepted: order?.accepted_at,
    prepared: order?.prepared_at,
    completed: order?.completed_at,
  };

  return (
    <>
      <Dialog open={order !== null} onOpenChange={(o) => !o && !pending && onClose()}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("orders.detailTitle", { code: order?.order_code ?? "" })}</DialogTitle>
            <DialogDescription>
              {order ? `${order.farmer_name} (${order.farmer_code}) - ${order.dealer_name}. ${t(`orders.fulfilments.${order.fulfilment}`)}.` : ""}
            </DialogDescription>
          </DialogHeader>

          {order && !["rejected", "cancelled"].includes(order.status ?? "") ? (
            <ol className="grid grid-cols-4 gap-2 text-xs">
              {STEPS.map((s, i) => {
                const done = Boolean(stepAt[s]);
                return (
                  <li key={s} className={cn("rounded-md border p-2", done ? "border-primary bg-primary/5" : "text-muted-foreground")}>
                    <div className="font-medium">{`${i + 1}. ${t(`orders.statuses.${s}`)}`}</div>
                    <div className="tabular-nums">{when(stepAt[s])}</div>
                  </li>
                );
              })}
            </ol>
          ) : order ? (
            <StatusBadge tone={statusTone[order.status ?? ""] ?? "neutral"}>{t(`orders.statuses.${order.status}`)}</StatusBadge>
          ) : null}

          <div className="rounded-lg border">
            {items.isLoading ? (
              <div className="p-3">
                <Spinner />
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("orders.fields.product")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("orders.fields.quantity")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("orders.fields.amount")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(items.data ?? []).map((i) => (
                    <tr key={i.id}>
                      <td className="px-3 py-2">
                        <div>{i.name}</div>
                        <div className="text-xs text-muted-foreground">{t("finance.each", { price: money(i.unit_price_tzs) })}</div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{format.number(Number(i.quantity))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(i.line_total_tzs)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-medium">
                    <td className="px-3 py-2" colSpan={2}>
                      {t("orders.fields.total")}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(order?.total_tzs)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          {order?.farmer_notes ? (
            <p className="text-sm">
              <span className="font-medium">{t("orders.fields.farmerNotes")}: </span>
              {order.farmer_notes}
            </p>
          ) : null}

          {dealerSide ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="o_paystatus">{t("orders.fields.paymentStatus")}</FieldLabel>
                <Select value={payment} onValueChange={setPayment}>
                  <SelectTrigger id="o_paystatus" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ORDER_PAYMENT_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`orders.paymentStatuses.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="o_dnote">{t("orders.fields.dealerNotes")}</FieldLabel>
                <Textarea id="o_dnote" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          ) : order?.dealer_notes ? (
            <p className="text-sm">
              <span className="font-medium">{t("orders.fields.dealerNotes")}: </span>
              {order.dealer_notes}
            </p>
          ) : null}

          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t("common.close")}
            </Button>
            {canCreate && order && ["placed", "accepted"].includes(order.status ?? "") ? (
              <Button type="button" variant="outline" disabled={pending} onClick={() => setCancel(true)}>
                {t("orders.cancel")}
              </Button>
            ) : null}
            {dealerSide && order ? (
              <>
                <Button type="button" variant="outline" disabled={pending} onClick={() => save({})}>
                  {t("common.save")}
                </Button>
                {open
                  ? (NEXT[order.status ?? ""] ?? []).map((s) => (
                      <Button key={s} type="button" variant={s === "rejected" ? "destructive" : "default"} disabled={pending} onClick={() => save({ status: s })}>
                        {pending ? <Spinner /> : null}
                        {t(`orders.actions.${s}`)}
                      </Button>
                    ))
                  : null}
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancel}
        onOpenChange={setCancel}
        title={t("orders.cancelTitle")}
        description={t("orders.cancelText")}
        confirmLabel={t("orders.cancel")}
        destructive
        pending={pending}
        onConfirm={doCancel}
      />
    </>
  );
}
