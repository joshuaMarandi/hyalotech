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
import { CropMultiSelect } from "@/components/forms/crop-multi-select";
import { createClient } from "@/lib/supabase/client";
import type { PestLibraryRow } from "@/lib/datasets";
import { pestLibrarySchema, type PestLibraryInput } from "@/lib/validation";

const empty: PestLibraryInput = {
  code: "",
  kind: "pest",
  name_en: "",
  name_sw: "",
  scientific_name: "",
  crops: [],
  symptoms_en: "",
  symptoms_sw: "",
  prevention_en: "",
  prevention_sw: "",
  control_en: "",
  control_sw: "",
  is_active: true,
};

const TEXTS = ["symptoms", "prevention", "control"] as const;

/** A pest, disease or deficiency with English and Swahili guidance. */
export function LibraryFormDialog({ open, onOpenChange, entry }: { open: boolean; onOpenChange: (open: boolean) => void; entry: PestLibraryRow | null }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<PestLibraryInput>({ resolver: zodResolver(pestLibrarySchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    const e = entry;
    form.reset(
      e
        ? {
            code: e.code,
            kind: e.kind as PestLibraryInput["kind"],
            name_en: e.name_en,
            name_sw: e.name_sw,
            scientific_name: e.scientific_name ?? "",
            crops: e.crops ?? [],
            symptoms_en: e.symptoms_en,
            symptoms_sw: e.symptoms_sw,
            prevention_en: e.prevention_en,
            prevention_sw: e.prevention_sw,
            control_en: e.control_en,
            control_sw: e.control_sw,
            is_active: e.is_active,
          }
        : empty,
    );
  }, [open, entry, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = { ...v, scientific_name: v.scientific_name || null };
      const db = createClient();
      const { error } = entry ? await db.from("pest_library").update(row).eq("id", entry.id) : await db.from("pest_library").insert(row);
      if (error) return void toast.error(error.code === "23505" ? t("library.duplicate") : error.message);
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["ref", "pest-library"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{entry ? t("library.editTitle") : t("library.addTitle")}</DialogTitle>
          <DialogDescription>{t("library.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="library-form" onSubmit={onSubmit} noValidate className="max-h-[65vh] overflow-y-auto pr-1">
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(errors.code)}>
                <FieldLabel htmlFor="l_code">{t("library.fields.code")} *</FieldLabel>
                <Input id="l_code" disabled={Boolean(entry)} aria-invalid={Boolean(errors.code)} {...form.register("code")} />
                {errors.code ? <FormFieldError error={errors.code} /> : <FieldDescription>{t("library.codeHint")}</FieldDescription>}
              </Field>
              <Field>
                <FieldLabel htmlFor="l_kind">{t("library.fields.kind")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="kind"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="l_kind" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["pest", "disease", "deficiency"] as const).map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(`library.kinds.${k}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field data-invalid={Boolean(errors.scientific_name)}>
                <FieldLabel htmlFor="l_sci">{t("library.fields.scientificName")}</FieldLabel>
                <Input id="l_sci" aria-invalid={Boolean(errors.scientific_name)} {...form.register("scientific_name")} />
                <FormFieldError error={errors.scientific_name} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.name_en)}>
                <FieldLabel htmlFor="l_name_en">{t("library.fields.nameEn")} *</FieldLabel>
                <Input id="l_name_en" aria-invalid={Boolean(errors.name_en)} {...form.register("name_en")} />
                <FormFieldError error={errors.name_en} />
              </Field>
              <Field data-invalid={Boolean(errors.name_sw)}>
                <FieldLabel htmlFor="l_name_sw">{t("library.fields.nameSw")} *</FieldLabel>
                <Input id="l_name_sw" aria-invalid={Boolean(errors.name_sw)} {...form.register("name_sw")} />
                <FormFieldError error={errors.name_sw} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="l_crops">{t("library.fields.crops")}</FieldLabel>
              <Controller control={form.control} name="crops" render={({ field }) => <CropMultiSelect id="l_crops" value={field.value} onChange={field.onChange} />} />
              <FieldDescription>{t("library.cropsHint")}</FieldDescription>
            </Field>
            {TEXTS.map((k) => (
              <div key={k} className="grid gap-4 sm:grid-cols-2">
                {(["en", "sw"] as const).map((lang) => {
                  const name = `${k}_${lang}` as const;
                  return (
                    <Field key={name} data-invalid={Boolean(errors[name])}>
                      <FieldLabel htmlFor={`l_${name}`}>{t(`library.fields.${k}${lang === "en" ? "En" : "Sw"}`)}</FieldLabel>
                      <Textarea id={`l_${name}`} rows={3} aria-invalid={Boolean(errors[name])} {...form.register(name)} />
                      <FormFieldError error={errors[name]} />
                    </Field>
                  );
                })}
              </div>
            ))}
            <Controller
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Switch id="l_active" checked={field.value} onCheckedChange={field.onChange} />
                  <FieldContent>
                    <FieldLabel htmlFor="l_active">{t("library.fields.active")}</FieldLabel>
                    <FieldDescription>{t("library.activeHint")}</FieldDescription>
                  </FieldContent>
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="library-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
