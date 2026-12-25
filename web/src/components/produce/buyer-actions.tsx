"use client";

import { useTransition } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useMoney } from "@/components/finance/shared";
import { createClient } from "@/lib/supabase/client";
import { inquirySchema, produceOrderSchema, toNumber, type InquiryInput, type ProduceOrderInput } from "@/lib/validation";
import { useKg } from "./shared";

export type ListingRef = {
  id: string;
  listing_code: string | null;
  crop_name: string;
  available_kg: number;
  /** Listing price converted to TZS per kg, when known. */
  price_per_kg: number | null;
};

/** Price per kg of a listing price given per unit. */
export function pricePerKg(price: number | null, unit: string | null, weight: number | null): number | null {
  if (price === null) return null;
  if (unit === "kg") return price;
  if (unit === "mt") return price / 1000;
  return weight ? price / weight : null;
}

function refresh(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ["list", "market-listings", "listing-detail", "buyer-dashboard", "request-matches"]) void qc.invalidateQueries({ queryKey: [k] });
}

/** Send an inquiry about a listing. The farmer's phone shows once they accept. */
export function InquiryDialog({ listing, onClose }: { listing: ListingRef; onClose: () => void }) {
  const t = useTranslations("produce.inquiry");
  const tc = useTranslations("common");
  const kg = useKg();
  const qc = useQueryClient();
  const [pending, start] = useTransition();
  const form = useForm<InquiryInput>({ resolver: zodResolver(inquirySchema), defaultValues: { quantity_kg: "", message: "" } });
  const { errors } = form.formState;
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const { error } = await createClient()
        .from("produce_inquiries")
        .insert({ listing_id: listing.id, quantity_kg: toNumber(v.quantity_kg), message: v.message.trim() } as never);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("sent"));
      refresh(qc);
      onClose();
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t("sendTitle", { crop: listing.crop_name })}</DialogTitle>
          <DialogDescription>{t("sendText")}</DialogDescription>
        </DialogHeader>
        <form id="inquiry-form" onSubmit={submit} className="space-y-4" noValidate>
          <Field data-invalid={Boolean(errors.quantity_kg)}>
            <FieldLabel htmlFor="inq_qty">{t("quantity")}</FieldLabel>
            <Input id="inq_qty" inputMode="decimal" {...form.register("quantity_kg")} />
            <FieldDescription>{t("available", { kg: kg(listing.available_kg) })}</FieldDescription>
            <FormFieldError error={errors.quantity_kg} />
          </Field>
          <Field data-invalid={Boolean(errors.message)}>
            <FieldLabel htmlFor="inq_msg">{t("message")} *</FieldLabel>
            <Textarea id="inq_msg" rows={4} maxLength={1000} {...form.register("message")} placeholder={t("messagePlaceholder")} />
            <FormFieldError error={errors.message} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="inquiry-form" disabled={pending}>
            {pending ? tc("saving") : t("send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Place an order on a listing; the farmer confirms it. */
export function OrderDialog({ listing, quantityKg, requestId, onClose }: { listing: ListingRef; quantityKg?: number; requestId?: string; onClose: () => void }) {
  const t = useTranslations("produce.order");
  const tc = useTranslations("common");
  const kg = useKg();
  const money = useMoney();
  const qc = useQueryClient();
  const [pending, start] = useTransition();
  const form = useForm<ProduceOrderInput>({
    resolver: zodResolver(produceOrderSchema),
    defaultValues: {
      quantity_kg: quantityKg ? String(Math.min(quantityKg, listing.available_kg)) : "",
      price_tzs_per_kg: listing.price_per_kg !== null ? String(Math.round(listing.price_per_kg * 100) / 100) : "",
      delivery_location: "",
      delivery_date: "",
      notes: "",
    },
  });
  const { errors } = form.formState;
  const [qtyRaw, priceRaw] = useWatch({ control: form.control, name: ["quantity_kg", "price_tzs_per_kg"] });
  const qty = toNumber(qtyRaw ?? "") ?? 0;
  const price = toNumber(priceRaw ?? "") ?? 0;
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const q = toNumber(v.quantity_kg) ?? 0;
      if (q > listing.available_kg) {
        form.setError("quantity_kg", { message: t("tooMuch", { kg: kg(listing.available_kg) }) });
        return;
      }
      const { error } = await createClient()
        .from("produce_orders")
        .insert({
          listing_id: listing.id,
          quantity_kg: q,
          price_tzs_per_kg: toNumber(v.price_tzs_per_kg),
          delivery_location: v.delivery_location.trim() || null,
          delivery_date: v.delivery_date || null,
          notes: v.notes.trim() || null,
          request_id: requestId ?? null,
        } as never);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("placed"));
      refresh(qc);
      onClose();
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t("placeTitle", { crop: listing.crop_name })}</DialogTitle>
          <DialogDescription>{t("placeText")}</DialogDescription>
        </DialogHeader>
        <form id="order-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field data-invalid={Boolean(errors.quantity_kg)}>
            <FieldLabel htmlFor="o_qty">{t("quantity")} *</FieldLabel>
            <Input id="o_qty" inputMode="decimal" {...form.register("quantity_kg")} />
            <FieldDescription>{t("available", { kg: kg(listing.available_kg) })}</FieldDescription>
            <FormFieldError error={errors.quantity_kg} />
          </Field>
          <Field data-invalid={Boolean(errors.price_tzs_per_kg)}>
            <FieldLabel htmlFor="o_price">{t("price")} *</FieldLabel>
            <Input id="o_price" inputMode="decimal" {...form.register("price_tzs_per_kg")} />
            <FormFieldError error={errors.price_tzs_per_kg} />
          </Field>
          <Field>
            <FieldLabel htmlFor="o_loc">{t("deliveryLocation")}</FieldLabel>
            <Input id="o_loc" {...form.register("delivery_location")} />
            <FormFieldError error={errors.delivery_location} />
          </Field>
          <Field>
            <FieldLabel htmlFor="o_date">{t("deliveryDate")}</FieldLabel>
            <Input id="o_date" type="date" {...form.register("delivery_date")} />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="o_notes">{t("notes")}</FieldLabel>
            <Textarea id="o_notes" rows={2} {...form.register("notes")} />
          </Field>
          <p className="text-sm sm:col-span-2">
            {t("total")}: <span className="font-semibold tabular-nums">{money(qty * price)}</span>
          </p>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="order-form" disabled={pending}>
            {pending ? tc("saving") : t("place")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Save or remove a supplier from the buyer's saved list. */
export function SaveSupplierButton({ farmerId, saved, size = "sm" }: { farmerId: string; saved: boolean; size?: "sm" | "icon-sm" }) {
  const t = useTranslations("produce.suppliers");
  const qc = useQueryClient();
  const [pending, start] = useTransition();
  const toggle = () =>
    start(async () => {
      const db = createClient();
      const { error } = saved
        ? await db.from("saved_suppliers").delete().eq("farmer_id", farmerId)
        : await db.from("saved_suppliers").insert({ farmer_id: farmerId } as never);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t(saved ? "removed" : "saved"));
      refresh(qc);
    });
  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <Button type="button" variant={saved ? "secondary" : "outline"} size={size} disabled={pending} onClick={toggle} aria-label={t(saved ? "unsave" : "save")} aria-pressed={saved}>
      <Icon aria-hidden />
      {size === "sm" ? t(saved ? "unsave" : "save") : null}
    </Button>
  );
}
