"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormFieldError } from "@/components/shared/form-field-error";
import type { Section } from "@/lib/survey/logic";
import { sectionSchema, type SectionInput } from "@/lib/validation";

/** Add or rename a questionnaire section (kept in the builder until saved). */
export function SectionDialog({
  open,
  onOpenChange,
  section,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section: Section | null;
  onSave: (values: SectionInput) => void;
}) {
  const t = useTranslations();
  const form = useForm<SectionInput>({ resolver: zodResolver(sectionSchema), defaultValues: { title: "", title_sw: "" } });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset({ title: section?.title ?? "", title_sw: section?.title_sw ?? "" });
  }, [open, section, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{section ? t("builder.renameSection") : t("builder.addSection")}</DialogTitle>
          <DialogDescription>{t("builder.sectionDescription")}</DialogDescription>
        </DialogHeader>
        <form id="section-form" onSubmit={form.handleSubmit(onSave)} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.title)}>
              <FieldLabel htmlFor="sec_title">{t("builder.fields.sectionTitle")} *</FieldLabel>
              <Input id="sec_title" aria-invalid={Boolean(errors.title)} {...form.register("title")} />
              <FormFieldError error={errors.title} />
            </Field>
            <Field data-invalid={Boolean(errors.title_sw)}>
              <FieldLabel htmlFor="sec_title_sw">{t("builder.fields.sectionTitleSw")}</FieldLabel>
              <Input id="sec_title_sw" aria-invalid={Boolean(errors.title_sw)} {...form.register("title_sw")} />
              <FormFieldError error={errors.title_sw} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="section-form">
            {section ? t("builder.applyChanges") : t("builder.addSection")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
