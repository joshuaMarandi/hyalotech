"use client";

import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useSession } from "@/components/providers/session-provider";
import type { Translate } from "@/components/shared/crud/crud-page";
import { useMoney } from "@/components/finance/shared";
import { createClient } from "@/lib/supabase/client";
import { FULFILMENTS, ORDER_PAYMENT_METHODS } from "@/lib/validation";

type Line = { key: string; productId: string; quantity: string };

/**
 * Places an order with one dealer. Prices come from the catalogue when the
 * order is saved, so the total shown here is a preview.
 */
export function PlaceOrderDialog({
  open,
  onOpenChange,
  dealerId: presetDealer,
  productId: presetProduct,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealerId?: string | null;
  productId?: string | null;
}) {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const queryClient = useQueryClient();
  const { role, userId } = useSession();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [dealer, setDealer] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [payment, setPayment] = useState<string>("cash");
  const [fulfilment, setFulfilment] = useState<string>("pickup");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [clientId, setClientId] = useState("");

  if (open && !opened) {
    setOpened(true);
    setDealer(presetDealer ?? "");
    setLines([{ key: crypto.randomUUID(), productId: presetProduct ?? "", quantity: "1" }]);
    setPayment("cash");
    setFulfilment("pickup");
    setNotes("");
    setError(null);
    setClientId(crypto.randomUUID());
    if (role !== "farmer") setFarmer(null);
  } else if (!open && opened) {
    setOpened(false);
  }

  // A farmer orders for their own record.
  const own = useQuery({
    queryKey: ["own-farmer", userId],
    enabled: open && role === "farmer",
    queryFn: async () => {
      const { data, error: e } = await createClient().from("farmers").select("id, farmer_code, full_name").eq("profile_id", userId).is("deleted_at", null).limit(1);
      if (e) throw e;
      return data[0] ? { id: data[0].id, farmer_code: data[0].farmer_code, full_name: data[0].full_name, village_name: null } : null;
    },
  });
  const buyer = role === "farmer" ? (own.data ?? null) : farmer;

  const dealers = useQuery({
    queryKey: ["dealer-options", "active"],
    enabled: open,
    queryFn: async () => {
      const { data, error: e } = await createClient().from("agro_dealers").select("id, business_name, delivers").eq("status", "active").is("deleted_at", null).order("business_name");
      if (e) throw e;
      return data;
    },
  });
  const products = useQuery({
    queryKey: ["dealer-products", dealer],
    enabled: Boolean(dealer),
    queryFn: async () => {
      const { data, error: e } = await createClient()
        .from("dealer_products")
        .select("id, name, price_tzs, pack_size, pack_unit")
        .eq("dealer_id", dealer)
        .eq("in_stock", true)
        .is("deleted_at", null)
        .order("name");
      if (e) throw e;
      return data;
    },
  });
  const priceOf = (id: string) => Number(products.data?.find((p) => p.id === id)?.price_tzs ?? 0);
  const total = lines.reduce((s, l) => s + priceOf(l.productId) * (Number(l.quantity.replace(",", ".")) || 0), 0);
  const delivers = dealers.data?.find((d) => d.id === dealer)?.delivers ?? false;

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const items = lines
        .filter((l) => l.productId)
        .map((l) => ({ product_id: l.productId, quantity: Number(l.quantity.replace(",", ".")) }));
      if (!buyer) return setError(t("orders.needFarmer"));
      if (!dealer || items.length === 0) return setError(t("orders.needItems"));
      if (items.some((i) => !Number.isFinite(i.quantity) || i.quantity <= 0)) return setError(t("orders.badQuantity"));
      const { error: e } = await createClient().rpc("place_order", {
        p_farmer_id: buyer.id,
        p_dealer_id: dealer,
        p_items: items,
        p_payment_method: payment,
        p_fulfilment: fulfilment,
        p_notes: notes || undefined,
        p_client_uuid: clientId,
      });
      if (e) return setError(e.message);
      toast.success(t("orders.placed"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("orders.placeTitle")}</DialogTitle>
          <DialogDescription>{t("orders.placeDescription")}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="o_farmer">{t("orders.fields.farmer")} *</FieldLabel>
              {role === "farmer" ? (
                <Input id="o_farmer" disabled value={own.data ? `${own.data.full_name} (${own.data.farmer_code})` : ""} />
              ) : (
                <FarmerPicker id="o_farmer" value={farmer} onChange={setFarmer} />
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="o_dealer">{t("orders.fields.dealer")} *</FieldLabel>
              <Select
                value={dealer}
                onValueChange={(v) => {
                  setDealer(v);
                  setLines([{ key: crypto.randomUUID(), productId: "", quantity: "1" }]);
                  setFulfilment("pickup");
                }}
              >
                <SelectTrigger id="o_dealer" className="w-full">
                  <SelectValue placeholder={t("orders.chooseDealer")} />
                </SelectTrigger>
                <SelectContent>
                  {(dealers.data ?? []).map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.business_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">{t("orders.fields.items")}</div>
            {lines.map((l, i) => (
              <div key={l.key} className="flex items-center gap-2">
                <Select value={l.productId} disabled={!dealer} onValueChange={(v) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, productId: v } : x)))}>
                  <SelectTrigger className="min-w-0 flex-1" aria-label={t("orders.fields.product")}>
                    <SelectValue placeholder={t("orders.chooseProduct")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(products.data ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {`${p.name} - ${money(p.price_tzs)}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  className="w-24"
                  inputMode="decimal"
                  aria-label={t("orders.fields.quantity")}
                  value={l.quantity}
                  onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={lines.length === 1}
                  aria-label={t("common.remove")}
                  onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                >
                  <X aria-hidden />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!dealer || lines.length >= 20}
                onClick={() => setLines((ls) => [...ls, { key: crypto.randomUUID(), productId: "", quantity: "1" }])}
              >
                <Plus aria-hidden />
                {t("orders.addItem")}
              </Button>
              <div className="text-sm">
                {t("orders.fields.total")}: <span className="font-semibold tabular-nums">{money(total)}</span>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="o_pay">{t("orders.fields.paymentMethod")}</FieldLabel>
              <Select value={payment} onValueChange={setPayment}>
                <SelectTrigger id="o_pay" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ORDER_PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {t(`finance.payments.${m}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="o_ful">{t("orders.fields.fulfilment")}</FieldLabel>
              <Select value={fulfilment} onValueChange={setFulfilment}>
                <SelectTrigger id="o_ful" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FULFILMENTS.filter((f) => f === "pickup" || delivers).map((f) => (
                    <SelectItem key={f} value={f}>
                      {t(`orders.fulfilments.${f}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="o_notes">{t("orders.fields.notes")}</FieldLabel>
            <Textarea id="o_notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" disabled={pending} onClick={submit}>
            {pending ? <Spinner /> : null}
            {t("orders.place")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
