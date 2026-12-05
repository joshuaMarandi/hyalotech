"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { CropRequirementRow } from "@/lib/datasets";
import { cropRequirementSchema, NUTRIENT_KEYS, SOIL_PARAMETER_KEYS, toNumber, type CropRequirementInput } from "@/lib/validation";
import { PARAMETER_UNITS } from "./soil-report";

const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

const empty: CropRequirementInput = {
  crop: "",
  parameter: "ph",
  unit: "pH",
  deficient_below: "",
  optimal_min: "",
  optimal_max: "",
  apply_nutrient: "",
  apply_deficient: "0",
  apply_low: "0",
  apply_optimal: "0",
  apply_high: "0",
  notes: "",
};

const CLASSES = ["deficient", "low", "optimal", "high"] as const;

/** Thresholds and apply rates for one crop and soil parameter. */
export function RequirementFormDialog({
  open,
  onOpenChange,
  requirement,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  requirement: CropRequirementRow | null;
}) {
  const t = useTranslations();
  const crops = useCrops();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<CropRequirementInput>({ resolver: zodResolver(cropRequirementSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    const r = requirement;
    form.reset(
      r
        ? {
            crop: r.crop,
            parameter: r.parameter as CropRequirementInput["parameter"],
            unit: r.unit,
            deficient_below: s(r.deficient_below),
            optimal_min: s(r.optimal_min),
            optimal_max: s(r.optimal_max),
            apply_nutrient: (r.apply_nutrient ?? "") as CropRequirementInput["apply_nutrient"],
            apply_deficient: s(r.apply_deficient),
            apply_low: s(r.apply_low),
            apply_optimal: s(r.apply_optimal),
            apply_high: s(r.apply_high),
            notes: r.notes ?? "",
          }
        : empty,
    );
  }, [open, requirement, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = {
        crop: v.crop,
        parameter: v.parameter,
        unit: v.unit,
        deficient_below: toNumber(v.deficient_below),
        optimal_min: toNumber(v.optimal_min)!,
        optimal_max: toNumber(v.optimal_max)!,
        apply_nutrient: v.apply_nutrient || null,
        apply_deficient: toNumber(v.apply_deficient) ?? 0,
        apply_low: toNumber(v.apply_low) ?? 0,
        apply_optimal: toNumber(v.apply_optimal) ?? 0,
        apply_high: toNumber(v.apply_high) ?? 0,
        // Once reviewed in the app the starting-value note no longer applies.
        notes: v.notes || null,
      };
      const db = createClient();
      const { error } = requirement
        ? await db.from("crop_requirements").update(row).eq("id", requirement.id)
        : await db.from("crop_requirements").insert(row);
      if (error) return void toast.error(error.code === "23505" ? t("reqs.duplicate") : error.message);
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["crop-requirements"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{requirement ? t("reqs.editTitle") : t("reqs.addTitle")}</DialogTitle>
          <DialogDescription>{t("reqs.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="req-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(errors.crop)}>
                <FieldLabel htmlFor="q_crop">{t("soil.fields.crop")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="crop"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange} disabled={Boolean(requirement)}>
                      <SelectTrigger id="q_crop" className="w-full" aria-invalid={Boolean(errors.crop)}>
                        <SelectValue placeholder={t("farms.selectCrop")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(crops.data ?? []).map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FormFieldError error={errors.crop} />
              </Field>
              <Field data-invalid={Boolean(errors.parameter)}>
                <FieldLabel htmlFor="q_param">{t("reqs.fields.parameter")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="parameter"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      disabled={Boolean(requirement)}
                      onValueChange={(v) => {
                        field.onChange(v);
                        form.setValue("unit", PARAMETER_UNITS[v as keyof typeof PARAMETER_UNITS] || "pH");
                      }}
                    >
                      <SelectTrigger id="q_param" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SOIL_PARAMETER_KEYS.map((p) => (
                          <SelectItem key={p} value={p}>
                            {t(`soil.params.${p}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FormFieldError error={errors.parameter} />
              </Field>
              <Field data-invalid={Boolean(errors.unit)}>
                <FieldLabel htmlFor="q_unit">{t("reqs.fields.unit")} *</FieldLabel>
                <Input id="q_unit" aria-invalid={Boolean(errors.unit)} {...form.register("unit")} />
                <FormFieldError error={errors.unit} />
              </Field>
            </div>
            <FieldSet>
              <FieldLegend>{t("reqs.thresholds")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-3">
                {(["deficient_below", "optimal_min", "optimal_max"] as const).map((k) => (
                  <Field key={k} data-invalid={Boolean(errors[k])}>
                    <FieldLabel htmlFor={`q_${k}`}>
                      {t(`reqs.fields.${k === "deficient_below" ? "deficientBelow" : k === "optimal_min" ? "optimalMin" : "optimalMax"}`)}
                      {k === "deficient_below" ? null : " *"}
                    </FieldLabel>
                    <Input id={`q_${k}`} inputMode="decimal" aria-invalid={Boolean(errors[k])} {...form.register(k)} />
                    <FormFieldError error={errors[k]} />
                  </Field>
                ))}
              </div>
              <FieldDescription>{t("reqs.thresholdsHint")}</FieldDescription>
            </FieldSet>
            <FieldSet>
              <FieldLegend>{t("reqs.applyRates")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-5">
                <Field>
                  <FieldLabel htmlFor="q_nutrient">{t("reqs.fields.applyNutrient")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="apply_nutrient"
                    render={({ field }) => (
                      <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
                        <SelectTrigger id="q_nutrient" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{t("reqs.adviceOnly")}</SelectItem>
                          {NUTRIENT_KEYS.map((n) => (
                            <SelectItem key={n} value={n}>
                              {t(`recs.nutrients.${n}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                {CLASSES.map((c) => {
                  const k = `apply_${c}` as const;
                  return (
                    <Field key={c} data-invalid={Boolean(errors[k])}>
                      <FieldLabel htmlFor={`q_${k}`}>{t(`soil.class.${c}`)}</FieldLabel>
                      <Input id={`q_${k}`} inputMode="decimal" aria-invalid={Boolean(errors[k])} {...form.register(k)} />
                      <FormFieldError error={errors[k]} />
                    </Field>
                  );
                })}
              </div>
              <FieldDescription>{t("reqs.applyHint")}</FieldDescription>
            </FieldSet>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="q_notes">{t("reqs.fields.notes")}</FieldLabel>
              <Textarea id="q_notes" rows={2} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="req-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
