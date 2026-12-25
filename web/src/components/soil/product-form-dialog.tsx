"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import type { FertilizerProductRow } from "@/lib/datasets";
import type { Json } from "@/lib/database.types";
import { COMPOSITION_KEYS, PRODUCT_KINDS, PRODUCT_STAGES, productSchema, toNumber, type ProductInput } from "@/lib/validation";

const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const emptyComposition = Object.fromEntries(COMPOSITION_KEYS.map((k) => [k, ""])) as ProductInput["composition"];

const empty: ProductInput = {
  name: "",
  brand: "",
  kind: "fertilizer",
  stage: "planting",
  unit: "kg",
  pack_size: "50",
  foliar_rate_per_ha: "",
  composition: emptyComposition,
  is_preferred: false,
  is_active: true,
  notes: "",
  confirm_status: "confirmed",
  status_note: "",
};

/** A fertilizer, foliar or lime product the calculator may recommend. */
export function ProductFormDialog({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: FertilizerProductRow | null;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<ProductInput>({ resolver: zodResolver(productSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    const p = product;
    const comp = (p?.composition ?? {}) as Record<string, number>;
    form.reset(
      p
        ? {
            name: p.name,
            brand: p.brand ?? "",
            kind: p.kind as ProductInput["kind"],
            stage: p.stage as ProductInput["stage"],
            unit: p.unit as ProductInput["unit"],
            pack_size: s(p.pack_size),
            foliar_rate_per_ha: s(p.foliar_rate_per_ha),
            composition: Object.fromEntries(COMPOSITION_KEYS.map((k) => [k, s(comp[k])])) as ProductInput["composition"],
            is_preferred: p.is_preferred,
            is_active: p.is_active,
            notes: p.notes ?? "",
            confirm_status: (p.confirm_status ?? "confirmed") as ProductInput["confirm_status"],
            status_note: p.status_note ?? "",
          }
        : empty,
    );
  }, [open, product, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const composition = Object.fromEntries(COMPOSITION_KEYS.flatMap((k) => (toNumber(v.composition[k]) ? [[k, toNumber(v.composition[k])]] : [])));
      const row = {
        name: v.name,
        brand: v.brand || null,
        kind: v.kind,
        stage: v.stage,
        unit: v.unit,
        pack_size: toNumber(v.pack_size),
        foliar_rate_per_ha: toNumber(v.foliar_rate_per_ha),
        composition: composition as Json,
        is_preferred: v.is_preferred,
        is_active: v.is_active,
        notes: v.notes || null,
        confirm_status: v.confirm_status,
        status_note: v.status_note || null,
      };
      const db = createClient();
      const { error } = product
        ? await db.from("fertilizer_products").update(row).eq("id", product.id)
        : await db.from("fertilizer_products").insert(row);
      if (error) return void toast.error(error.code === "23505" ? t("products.duplicate") : error.message);
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  const compError = (errors.composition as { message?: string } | undefined)?.message ? (errors.composition as never) : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{product ? t("products.editTitle") : t("products.addTitle")}</DialogTitle>
          <DialogDescription>{t("products.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="product-form" onSubmit={onSubmit} noValidate className="max-h-[65vh] overflow-y-auto pr-1">
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor="p_name">{t("products.fields.name")} *</FieldLabel>
                <Input id="p_name" aria-invalid={Boolean(errors.name)} {...form.register("name")} />
                <FormFieldError error={errors.name} />
              </Field>
              <Field data-invalid={Boolean(errors.brand)}>
                <FieldLabel htmlFor="p_brand">{t("products.fields.brand")}</FieldLabel>
                <Input id="p_brand" aria-invalid={Boolean(errors.brand)} {...form.register("brand")} />
                <FormFieldError error={errors.brand} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="p_kind">{t("products.fields.kind")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="kind"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="p_kind" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRODUCT_KINDS.map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(`products.kinds.${k}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="p_stage">{t("products.fields.stage")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="stage"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="p_stage" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRODUCT_STAGES.map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(`products.stages.${k}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="p_unit">{t("products.fields.unit")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="unit"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="p_unit" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="kg">kg</SelectItem>
                        <SelectItem value="l">l</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field data-invalid={Boolean(errors.pack_size)}>
                <FieldLabel htmlFor="p_pack">{t("products.fields.packSize")}</FieldLabel>
                <Input id="p_pack" inputMode="decimal" aria-invalid={Boolean(errors.pack_size)} {...form.register("pack_size")} />
                <FormFieldError error={errors.pack_size} />
              </Field>
              <Field data-invalid={Boolean(errors.foliar_rate_per_ha)}>
                <FieldLabel htmlFor="p_foliar">{t("products.fields.foliarRate")}</FieldLabel>
                <Input id="p_foliar" inputMode="decimal" aria-invalid={Boolean(errors.foliar_rate_per_ha)} {...form.register("foliar_rate_per_ha")} />
                <FormFieldError error={errors.foliar_rate_per_ha} />
              </Field>
            </div>
            <FieldSet>
              <FieldLegend>{t("products.fields.composition")}</FieldLegend>
              <FieldDescription>{t("products.compositionHint")}</FieldDescription>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                {COMPOSITION_KEYS.map((k) => (
                  <Field key={k} data-invalid={Boolean(errors.composition?.[k])}>
                    <FieldLabel htmlFor={`p_c_${k}`}>{t(`products.nutrients.${k}`)}</FieldLabel>
                    <Input id={`p_c_${k}`} inputMode="decimal" aria-invalid={Boolean(errors.composition?.[k])} {...form.register(`composition.${k}`)} />
                    <FormFieldError error={errors.composition?.[k]} />
                  </Field>
                ))}
              </div>
              <FormFieldError error={compError} />
            </FieldSet>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="is_preferred"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Switch id="p_preferred" checked={field.value} onCheckedChange={field.onChange} />
                    <FieldContent>
                      <FieldLabel htmlFor="p_preferred">{t("products.fields.preferred")}</FieldLabel>
                      <FieldDescription>{t("products.preferredHint")}</FieldDescription>
                    </FieldContent>
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="is_active"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Switch id="p_active" checked={field.value} onCheckedChange={field.onChange} />
                    <FieldContent>
                      <FieldLabel htmlFor="p_active">{t("products.fields.active")}</FieldLabel>
                      <FieldDescription>{t("products.activeHint")}</FieldDescription>
                    </FieldContent>
                  </Field>
                )}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="p_confirm">{t("products.fields.confirmStatus")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="confirm_status"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="p_confirm" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["confirmed", "confirm", "assumed"] as const).map((c) => (
                          <SelectItem key={c} value={c}>
                            {t(`products.confirm.${c}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>{t("products.confirmHint")}</FieldDescription>
              </Field>
              <Field data-invalid={Boolean(errors.status_note)}>
                <FieldLabel htmlFor="p_status_note">{t("products.fields.statusNote")}</FieldLabel>
                <Input id="p_status_note" aria-invalid={Boolean(errors.status_note)} {...form.register("status_note")} />
                <FormFieldError error={errors.status_note} />
              </Field>
            </div>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="p_notes">{t("products.fields.notes")}</FieldLabel>
              <Textarea id="p_notes" rows={2} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="product-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
