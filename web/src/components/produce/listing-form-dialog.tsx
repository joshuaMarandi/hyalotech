"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropOptions } from "@/components/finance/shared";
import { useCropNames } from "@/hooks/use-reference";
import type { ListingRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import {
  LISTING_STATUSES,
  PRODUCE_AVAILABILITY,
  PRODUCE_GRADES,
  PRODUCE_METHODS,
  PRODUCE_UNITS,
  listingSchema,
  toNumber,
  type ListingInput,
} from "@/lib/validation";
import { ListingFiles } from "./shared";

const NONE = "none";
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));

const empty = (): ListingInput => ({
  farmer_id: "",
  harvest_id: "",
  crop: "",
  variety: "",
  quantity: "",
  unit: "kg",
  weight_per_unit_kg: "",
  price_tzs: "",
  price_negotiable: false,
  harvest_date: "",
  grade: "",
  moisture_pct: "",
  production_method: "",
  availability: "ready_now",
  available_from: "",
  status: "published",
  description: "",
});

function toValues(r: ListingRow): ListingInput {
  return {
    farmer_id: r.farmer_id ?? "",
    harvest_id: r.harvest_id ?? "",
    crop: r.crop ?? "",
    variety: r.variety ?? "",
    quantity: str(r.quantity),
    unit: (r.unit as ListingInput["unit"]) ?? "kg",
    weight_per_unit_kg: str(r.weight_per_unit_kg),
    price_tzs: str(r.price_tzs),
    price_negotiable: Boolean(r.price_negotiable),
    harvest_date: r.harvest_date ?? "",
    grade: r.grade ?? "",
    moisture_pct: str(r.moisture_pct),
    production_method: r.production_method ?? "",
    availability: (r.availability as ListingInput["availability"]) ?? "ready_now",
    available_from: r.available_from ?? "",
    status: (r.status as ListingInput["status"]) ?? "draft",
    description: r.description ?? "",
  };
}

/** Create or edit a produce listing. Ready-now listings come from a harvest batch and cannot offer more than its unsold stock. */
export function ListingFormDialog({ open, listing, onOpenChange }: { open: boolean; listing: ListingRow | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("produce");
  const tc = useTranslations("common");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const crops = useCropOptions();
  const cropName = useCropNames();
  // The parent mounts the dialog afresh for each listing, so the initial values come from props.
  const [farmer, setFarmer] = useState<FarmerOption | null>(
    listing?.farmer_id ? { id: listing.farmer_id, farmer_code: listing.farmer_code ?? "", full_name: listing.farmer_name ?? "", village_name: null } : null,
  );
  const [savedId, setSavedId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editing = Boolean(listing);
  const form = useForm<ListingInput>({ resolver: zodResolver(listingSchema), defaultValues: listing ? toValues(listing) : empty() });
  const { errors } = form.formState;
  const [farmerId, harvestId, unit, availability, negotiable] = useWatch({ control: form.control, name: ["farmer_id", "harvest_id", "unit", "availability", "price_negotiable"] });

  const batches = useQuery({
    queryKey: ["listing-batches", farmerId],
    enabled: open && Boolean(farmerId),
    queryFn: async () => {
      const { data, error } = await createClient().rpc("harvest_batches_available", { p_farmer: farmerId });
      if (error) throw error;
      return (data ?? []).filter((b) => Number(b.remaining_kg) > 0 || b.id === listing?.harvest_id);
    },
  });
  const batch = (batches.data ?? []).find((b) => b.id === harvestId);

  function pickBatch(id: string) {
    form.setValue("harvest_id", id === NONE ? "" : id, { shouldValidate: true });
    const b = (batches.data ?? []).find((x) => x.id === id);
    if (!b) return;
    if (b.crop) form.setValue("crop", b.crop, { shouldValidate: true });
    if (b.variety && !form.getValues("variety")) form.setValue("variety", b.variety);
    if (b.harvested_on) form.setValue("harvest_date", b.harvested_on);
    if (b.grade && (PRODUCE_GRADES as readonly string[]).includes(b.grade)) form.setValue("grade", b.grade);
    form.setValue("unit", "kg");
    form.setValue("quantity", String(Math.floor(Number(b.remaining_kg))), { shouldValidate: true });
  }

  const onSubmit = form.handleSubmit((v) =>
    start(async () => {
      const row = {
        farmer_id: v.farmer_id,
        harvest_id: v.harvest_id || null,
        crop: v.crop,
        variety: v.variety || null,
        quantity: toNumber(v.quantity),
        unit: v.unit,
        weight_per_unit_kg: v.unit === "bags" || v.unit === "crates" ? toNumber(v.weight_per_unit_kg) : null,
        price_tzs: toNumber(v.price_tzs),
        price_negotiable: v.price_negotiable,
        harvest_date: v.harvest_date || null,
        grade: v.grade || null,
        moisture_pct: toNumber(v.moisture_pct),
        production_method: v.production_method || null,
        availability: v.availability,
        available_from: v.availability === "ready_now" ? null : v.available_from || null,
        status: v.status,
        description: v.description || null,
      };
      const db = createClient();
      const res = listing
        ? await db.from("produce_listings").update(row as never).eq("id", listing.id ?? "").select("id").single()
        : await db.from("produce_listings").insert(row as never).select("id").single();
      if (res.error) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t(listing ? "updated" : "created"));
      void queryClient.invalidateQueries({ queryKey: ["list"] });
      if (listing) onOpenChange(false);
      else setSavedId(res.data.id);
    }),
  );

  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}` as "units.kg") }));
  const sel = (name: keyof ListingInput, options: { value: string; label: string }[], allowNone = true) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Select value={(field.value as string) || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
          <SelectTrigger id={`l_${name}`} className="w-full" aria-invalid={Boolean(errors[name])}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {allowNone ? <SelectItem value={NONE}>{tc("notSet")}</SelectItem> : null}
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="@container/dialog max-h-[94svh] w-[96vw] max-w-[min(96vw,64rem)] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t(editing ? "editTitle" : savedId ? "addPhotosTitle" : "addTitle")}</DialogTitle>
          <DialogDescription>{t(savedId ? "addPhotosText" : "formDescription")}</DialogDescription>
        </DialogHeader>
        {savedId ? (
          <>
            <ListingFiles listingId={savedId} canEdit />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>{tc("done")}</Button>
            </DialogFooter>
          </>
        ) : (
          <form id="listing-form" onSubmit={onSubmit} className="space-y-6" noValidate>
            <div className="grid gap-4 sm:grid-cols-2 @3xl/dialog:grid-cols-3">
              <Field data-invalid={Boolean(errors.farmer_id)} className="sm:col-span-2 @3xl/dialog:col-span-1">
                <FieldLabel htmlFor="l_farmer">{t("fields.farmer")} *</FieldLabel>
                <FarmerPicker
                  id="l_farmer"
                  value={farmer}
                  disabled={editing}
                  invalid={Boolean(errors.farmer_id)}
                  onChange={(f) => {
                    setFarmer(f);
                    form.setValue("farmer_id", f?.id ?? "", { shouldValidate: Boolean(f) });
                    form.setValue("harvest_id", "");
                  }}
                />
                <FormFieldError error={errors.farmer_id} />
              </Field>
              <Field>
                <FieldLabel htmlFor="l_availability">{t("fields.availability")} *</FieldLabel>
                {sel("availability", opts(PRODUCE_AVAILABILITY, "availabilities"), false)}
              </Field>
              <Field>
                <FieldLabel htmlFor="l_status">{t("fields.status")} *</FieldLabel>
                {sel("status", opts(LISTING_STATUSES, "statuses"), false)}
              </Field>

              {availability === "ready_now" ? (
                <Field data-invalid={Boolean(errors.harvest_id)} className="sm:col-span-2 @3xl/dialog:col-span-3">
                  <FieldLabel htmlFor="l_harvest">{t("fields.harvestBatch")} *</FieldLabel>
                  <Select value={harvestId || NONE} onValueChange={pickBatch} disabled={!farmerId}>
                    <SelectTrigger id="l_harvest" className="w-full" aria-invalid={Boolean(errors.harvest_id)}>
                      <SelectValue placeholder={t("chooseBatch")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("chooseBatch")}</SelectItem>
                      {(batches.data ?? []).map((b) => (
                        <SelectItem key={b.id ?? ""} value={b.id ?? ""}>
                          {[b.harvested_on, cropName(b.crop), b.variety, b.farm_code, t("batchLeft", { kg: format.number(Number(b.remaining_kg), { maximumFractionDigits: 0 }) })]
                            .filter(Boolean)
                            .join(" · ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    {!farmerId
                      ? t("pickFarmerFirst")
                      : batches.data && batches.data.length === 0
                        ? t("noStock")
                        : batch
                          ? t("batchCap", { kg: format.number(Number(batch.remaining_kg), { maximumFractionDigits: 0 }) })
                          : t("batchHint")}
                  </FieldDescription>
                  <FormFieldError error={errors.harvest_id} />
                </Field>
              ) : (
                <Field data-invalid={Boolean(errors.available_from)}>
                  <FieldLabel htmlFor="l_available_from">{t("fields.availableFrom")} *</FieldLabel>
                  <Input id="l_available_from" type="date" {...form.register("available_from")} aria-invalid={Boolean(errors.available_from)} />
                  <FormFieldError error={errors.available_from} />
                </Field>
              )}

              <Field data-invalid={Boolean(errors.crop)}>
                <FieldLabel htmlFor="l_crop">{t("fields.crop")} *</FieldLabel>
                {sel("crop", crops, false)}
                <FormFieldError error={errors.crop} />
              </Field>
              <Field>
                <FieldLabel htmlFor="l_variety">{t("fields.variety")}</FieldLabel>
                <Input id="l_variety" {...form.register("variety")} />
                <FormFieldError error={errors.variety} />
              </Field>
              <Field data-invalid={Boolean(errors.quantity)}>
                <FieldLabel htmlFor="l_quantity">{t("fields.quantity")} *</FieldLabel>
                <div className="flex gap-2">
                  <Input id="l_quantity" inputMode="decimal" {...form.register("quantity")} aria-invalid={Boolean(errors.quantity)} />
                  <div className="w-32 shrink-0">{sel("unit", opts(PRODUCE_UNITS, "units"), false)}</div>
                </div>
                <FormFieldError error={errors.quantity} />
              </Field>
              {unit === "bags" || unit === "crates" ? (
                <Field data-invalid={Boolean(errors.weight_per_unit_kg)}>
                  <FieldLabel htmlFor="l_weight">{t("fields.weightPerUnit")} *</FieldLabel>
                  <Input id="l_weight" inputMode="decimal" {...form.register("weight_per_unit_kg")} aria-invalid={Boolean(errors.weight_per_unit_kg)} />
                  <FormFieldError error={errors.weight_per_unit_kg} />
                </Field>
              ) : null}
              <Field data-invalid={Boolean(errors.price_tzs)}>
                <FieldLabel htmlFor="l_price">{t("fields.pricePerUnit", { unit: t(`units.${unit}`) })}</FieldLabel>
                <Input id="l_price" inputMode="decimal" {...form.register("price_tzs")} aria-invalid={Boolean(errors.price_tzs)} />
                <div className="flex items-center gap-2 pt-1">
                  <Controller control={form.control} name="price_negotiable" render={({ field }) => <Switch id="l_negotiable" checked={field.value} onCheckedChange={field.onChange} />} />
                  <label htmlFor="l_negotiable" className="text-sm">
                    {t("fields.negotiable")}
                  </label>
                </div>
                {!negotiable ? <FormFieldError error={errors.price_tzs} /> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="l_harvest_date">{t("fields.harvestDate")}</FieldLabel>
                <Input id="l_harvest_date" type="date" {...form.register("harvest_date")} />
              </Field>
              <Field>
                <FieldLabel htmlFor="l_grade">{t("fields.grade")}</FieldLabel>
                {sel("grade", opts(PRODUCE_GRADES, "grades"))}
                <FieldDescription>{t("verifyHint")}</FieldDescription>
              </Field>
              <Field data-invalid={Boolean(errors.moisture_pct)}>
                <FieldLabel htmlFor="l_moisture">{t("fields.moisture")}</FieldLabel>
                <Input id="l_moisture" inputMode="decimal" {...form.register("moisture_pct")} aria-invalid={Boolean(errors.moisture_pct)} />
                <FormFieldError error={errors.moisture_pct} />
              </Field>
              <Field>
                <FieldLabel htmlFor="l_production_method">{t("fields.method")}</FieldLabel>
                {sel("production_method", opts(PRODUCE_METHODS, "methods"))}
              </Field>
              <Field className="sm:col-span-2 @3xl/dialog:col-span-3">
                <FieldLabel htmlFor="l_description">{t("fields.description")}</FieldLabel>
                <Textarea id="l_description" rows={3} {...form.register("description")} />
                <FormFieldError error={errors.description} />
              </Field>
            </div>
            {listing?.id ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("files.title")}</p>
                <ListingFiles listingId={listing.id} canEdit />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("photosAfterSave")}</p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? tc("saving") : tc("save")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
