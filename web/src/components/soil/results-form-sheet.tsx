"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";
import { MICRONUTRIENTS, soilResultSchema, TEXTURES, toNumber, type SoilResultInput } from "@/lib/validation";
import type { SoilResultRow } from "./soil-report";

type NumKey = Exclude<keyof SoilResultInput, "texture" | "analysed_on" | "lab_reference" | "method_notes">;

const MAIN: { key: NumKey; unit: string }[] = [
  { key: "ph", unit: "" },
  { key: "organic_matter_pct", unit: "%" },
  { key: "nitrogen_pct", unit: "%" },
  { key: "phosphorus_mgkg", unit: "mg/kg" },
  { key: "potassium_cmolkg", unit: "cmol/kg" },
  { key: "calcium_cmolkg", unit: "cmol/kg" },
  { key: "magnesium_cmolkg", unit: "cmol/kg" },
  { key: "cec_cmolkg", unit: "cmol/kg" },
  { key: "ec_dsm", unit: "dS/m" },
];

const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function toForm(r: SoilResultRow | null): SoilResultInput {
  const m = ((r?.micronutrients ?? {}) as Record<string, number | null>) || {};
  return {
    ph: str(r?.ph),
    organic_matter_pct: str(r?.organic_matter_pct),
    nitrogen_pct: str(r?.nitrogen_pct),
    phosphorus_mgkg: str(r?.phosphorus_mgkg),
    potassium_cmolkg: str(r?.potassium_cmolkg),
    calcium_cmolkg: str(r?.calcium_cmolkg),
    magnesium_cmolkg: str(r?.magnesium_cmolkg),
    cec_cmolkg: str(r?.cec_cmolkg),
    ec_dsm: str(r?.ec_dsm),
    s: str(m.s),
    zn: str(m.zn),
    b: str(m.b),
    cu: str(m.cu),
    fe: str(m.fe),
    mn: str(m.mn),
    texture: (r?.texture as SoilResultInput["texture"]) ?? "",
    analysed_on: r?.analysed_on ?? new Date().toISOString().slice(0, 10),
    lab_reference: r?.lab_reference ?? "",
    method_notes: r?.method_notes ?? "",
  };
}

/** Enter or correct the lab values of one sample. Saving moves the sample to Results uploaded. */
export function ResultsFormSheet({
  sample,
  result,
  open,
  onOpenChange,
}: {
  sample: { id: string; sample_code: string };
  result: SoilResultRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<SoilResultInput>({ resolver: zodResolver(soilResultSchema), defaultValues: toForm(result) });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset(toForm(result));
  }, [open, result, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const micronutrients = Object.fromEntries(MICRONUTRIENTS.flatMap((k) => (toNumber(v[k]) === null ? [] : [[k, toNumber(v[k])]])));
      const row = {
        sample_id: sample.id,
        ph: toNumber(v.ph),
        organic_matter_pct: toNumber(v.organic_matter_pct),
        nitrogen_pct: toNumber(v.nitrogen_pct),
        phosphorus_mgkg: toNumber(v.phosphorus_mgkg),
        potassium_cmolkg: toNumber(v.potassium_cmolkg),
        calcium_cmolkg: toNumber(v.calcium_cmolkg),
        magnesium_cmolkg: toNumber(v.magnesium_cmolkg),
        cec_cmolkg: toNumber(v.cec_cmolkg),
        ec_dsm: toNumber(v.ec_dsm),
        micronutrients: micronutrients as Json,
        texture: v.texture || null,
        analysed_on: v.analysed_on || null,
        lab_reference: v.lab_reference || null,
        method_notes: v.method_notes || null,
      };
      const db = createClient();
      const { error } = result
        ? await db.from("soil_results").update(row).eq("id", result.id)
        : await db.from("soil_results").insert(row);
      if (error) return void toast.error(error.message);
      toast.success(t("soil.resultsSaved", { code: sample.sample_code }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["soil-result", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["sample", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["list"] }),
      ]);
      onOpenChange(false);
    }),
  );

  const numberField = (key: NumKey, unit: string, label: string) => (
    <Field key={key} data-invalid={Boolean(errors[key])}>
      <FieldLabel htmlFor={`r_${key}`}>
        {label}
        {unit ? <span className="font-normal text-muted-foreground"> ({unit})</span> : null}
        {key === "ph" ? " *" : null}
      </FieldLabel>
      <Input id={`r_${key}`} inputMode="decimal" aria-invalid={Boolean(errors[key])} {...form.register(key)} />
      <FormFieldError error={errors[key]} />
    </Field>
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{result ? t("soil.editResults") : t("soil.enterResults")}</SheetTitle>
          <SheetDescription className="font-mono text-xs">{sample.sample_code}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <form id="results-form" onSubmit={onSubmit} noValidate className="space-y-6 p-6">
            <FieldSet>
              <FieldLegend>{t("soil.resultsMain")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-2">
                {MAIN.map((m) => numberField(m.key, m.unit, t(`soil.resultFields.${m.key as "ph"}`)))}
              </div>
            </FieldSet>
            <FieldSet>
              <FieldLegend>{t("soil.resultsMicro")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-3">{MICRONUTRIENTS.map((k) => numberField(k, "mg/kg", t(`soil.micro.${k}`)))}</div>
            </FieldSet>
            <FieldGroup className="gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.texture)}>
                  <FieldLabel htmlFor="r_texture">{t("soil.fields.texture")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="texture"
                    render={({ field }) => (
                      <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
                        <SelectTrigger id="r_texture" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{t("common.none")}</SelectItem>
                          {TEXTURES.map((x) => (
                            <SelectItem key={x} value={x}>
                              {t(`soil.texture.${x}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field data-invalid={Boolean(errors.analysed_on)}>
                  <FieldLabel htmlFor="r_analysed_on">{t("soil.fields.analysedOn")}</FieldLabel>
                  <Input id="r_analysed_on" type="date" aria-invalid={Boolean(errors.analysed_on)} {...form.register("analysed_on")} />
                  <FormFieldError error={errors.analysed_on} />
                </Field>
              </div>
              <Field data-invalid={Boolean(errors.lab_reference)}>
                <FieldLabel htmlFor="r_lab_reference">{t("soil.fields.labReference")}</FieldLabel>
                <Input id="r_lab_reference" aria-invalid={Boolean(errors.lab_reference)} {...form.register("lab_reference")} />
                <FormFieldError error={errors.lab_reference} />
              </Field>
              <Field data-invalid={Boolean(errors.method_notes)}>
                <FieldLabel htmlFor="r_method_notes">{t("soil.fields.methodNotes")}</FieldLabel>
                <Textarea id="r_method_notes" rows={3} aria-invalid={Boolean(errors.method_notes)} {...form.register("method_notes")} />
                <FormFieldError error={errors.method_notes} />
              </Field>
            </FieldGroup>
          </form>
        </ScrollArea>
        <SheetFooter className="flex-row justify-end border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="results-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("soil.saveResults")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
