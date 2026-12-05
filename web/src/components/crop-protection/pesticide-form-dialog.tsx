"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { LibraryMultiSelect } from "@/components/forms/library-multi-select";
import { createClient } from "@/lib/supabase/client";
import type { PesticideRow } from "@/lib/datasets";
import { pesticideSchema, toNumber, type PesticideInput } from "@/lib/validation";

export const WHO_CLASSES = ["Ia", "Ib", "II", "III", "U"] as const;
const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

const empty: PesticideInput = {
  name: "",
  active_ingredient: "",
  formulation: "",
  registration_no: "",
  rate: "",
  phi_days: "",
  rei_hours: "",
  who_class: "",
  targets: [],
  is_active: true,
  notes: "",
};

/** A registered pesticide and the library entries it controls. */
export function PesticideFormDialog({ open, onOpenChange, pesticide }: { open: boolean; onOpenChange: (open: boolean) => void; pesticide: PesticideRow | null }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<PesticideInput>({ resolver: zodResolver(pesticideSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    const p = pesticide;
    form.reset(
      p
        ? {
            name: p.name,
            active_ingredient: p.active_ingredient,
            formulation: p.formulation ?? "",
            registration_no: p.registration_no ?? "",
            rate: p.rate ?? "",
            phi_days: s(p.phi_days),
            rei_hours: s(p.rei_hours),
            who_class: (p.who_class ?? "") as PesticideInput["who_class"],
            targets: p.pesticide_targets.map((x) => x.library_id),
            is_active: p.is_active,
            notes: p.notes ?? "",
          }
        : empty,
    );
  }, [open, pesticide, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = {
        name: v.name,
        active_ingredient: v.active_ingredient,
        formulation: v.formulation || null,
        registration_no: v.registration_no || null,
        rate: v.rate || null,
        phi_days: toNumber(v.phi_days),
        rei_hours: toNumber(v.rei_hours),
        who_class: v.who_class || null,
        is_active: v.is_active,
        notes: v.notes || null,
      };
      const db = createClient();
      const saved = pesticide
        ? await db.from("pesticides").update(row).eq("id", pesticide.id).select("id").single()
        : await db.from("pesticides").insert(row).select("id").single();
      if (saved.error) return void toast.error(saved.error.code === "23505" ? t("pesticides.duplicate") : saved.error.message);
      // Replace the target list.
      const id = saved.data.id;
      const before = pesticide?.pesticide_targets.map((x) => x.library_id) ?? [];
      const removed = before.filter((x) => !v.targets.includes(x));
      const added = v.targets.filter((x) => !before.includes(x));
      if (removed.length) {
        const { error } = await db.from("pesticide_targets").delete().eq("pesticide_id", id).in("library_id", removed);
        if (error) return void toast.error(error.message);
      }
      if (added.length) {
        const { error } = await db.from("pesticide_targets").insert(added.map((library_id) => ({ pesticide_id: id, library_id })));
        if (error) return void toast.error(error.message);
      }
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["pesticides-for"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{pesticide ? t("pesticides.editTitle") : t("pesticides.addTitle")}</DialogTitle>
          <DialogDescription>{t("pesticides.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="pesticide-form" onSubmit={onSubmit} noValidate className="max-h-[65vh] overflow-y-auto pr-1">
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor="x_name">{t("pesticides.fields.name")} *</FieldLabel>
                <Input id="x_name" aria-invalid={Boolean(errors.name)} {...form.register("name")} />
                <FormFieldError error={errors.name} />
              </Field>
              <Field data-invalid={Boolean(errors.active_ingredient)}>
                <FieldLabel htmlFor="x_ai">{t("pesticides.fields.activeIngredient")} *</FieldLabel>
                <Input id="x_ai" aria-invalid={Boolean(errors.active_ingredient)} {...form.register("active_ingredient")} />
                <FormFieldError error={errors.active_ingredient} />
              </Field>
              <Field data-invalid={Boolean(errors.formulation)}>
                <FieldLabel htmlFor="x_form">{t("pesticides.fields.formulation")}</FieldLabel>
                <Input id="x_form" aria-invalid={Boolean(errors.formulation)} {...form.register("formulation")} />
                <FormFieldError error={errors.formulation} />
              </Field>
              <Field data-invalid={Boolean(errors.registration_no)}>
                <FieldLabel htmlFor="x_reg">{t("pesticides.fields.registrationNo")}</FieldLabel>
                <Input id="x_reg" aria-invalid={Boolean(errors.registration_no)} {...form.register("registration_no")} />
                {errors.registration_no ? <FormFieldError error={errors.registration_no} /> : <FieldDescription>{t("pesticides.registrationHint")}</FieldDescription>}
              </Field>
            </div>
            <Field data-invalid={Boolean(errors.rate)}>
              <FieldLabel htmlFor="x_rate">{t("pesticides.fields.rate")}</FieldLabel>
              <Input id="x_rate" placeholder={t("pesticides.ratePlaceholder")} aria-invalid={Boolean(errors.rate)} {...form.register("rate")} />
              <FormFieldError error={errors.rate} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(errors.phi_days)}>
                <FieldLabel htmlFor="x_phi">{t("pesticides.fields.phiDays")}</FieldLabel>
                <Input id="x_phi" inputMode="numeric" aria-invalid={Boolean(errors.phi_days)} {...form.register("phi_days")} />
                {errors.phi_days ? <FormFieldError error={errors.phi_days} /> : <FieldDescription>{t("pesticides.phiHint")}</FieldDescription>}
              </Field>
              <Field data-invalid={Boolean(errors.rei_hours)}>
                <FieldLabel htmlFor="x_rei">{t("pesticides.fields.reiHours")}</FieldLabel>
                <Input id="x_rei" inputMode="numeric" aria-invalid={Boolean(errors.rei_hours)} {...form.register("rei_hours")} />
                {errors.rei_hours ? <FormFieldError error={errors.rei_hours} /> : <FieldDescription>{t("pesticides.reiHint")}</FieldDescription>}
              </Field>
              <Field>
                <FieldLabel htmlFor="x_who">{t("pesticides.fields.whoClass")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="who_class"
                  render={({ field }) => (
                    <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
                      <SelectTrigger id="x_who" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t("pesticides.whoUnknown")}</SelectItem>
                        {WHO_CLASSES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {t(`pesticides.who.${c}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="x_targets">{t("pesticides.fields.targets")}</FieldLabel>
              <Controller control={form.control} name="targets" render={({ field }) => <LibraryMultiSelect id="x_targets" value={field.value} onChange={field.onChange} />} />
            </Field>
            <Controller
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Switch id="x_active" checked={field.value} onCheckedChange={field.onChange} />
                  <FieldContent>
                    <FieldLabel htmlFor="x_active">{t("pesticides.fields.active")}</FieldLabel>
                    <FieldDescription>{t("pesticides.activeHint")}</FieldDescription>
                  </FieldContent>
                </Field>
              )}
            />
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="x_notes">{t("pesticides.fields.notes")}</FieldLabel>
              <Textarea id="x_notes" rows={2} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="pesticide-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
