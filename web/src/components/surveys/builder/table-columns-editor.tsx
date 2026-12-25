"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { TABLE_COLUMN_TYPES, TABLE_MAX_COLUMNS } from "@/lib/survey/logic";
import type { QuestionInput } from "@/lib/validation";

/** Columns of a table question: each has its own type; the officer adds the rows. */
export function TableColumnsEditor({ form }: { form: UseFormReturn<QuestionInput> }) {
  const t = useTranslations("builder");
  const columns = useFieldArray({ control: form.control, name: "columns" });
  const types = useWatch({ control: form.control, name: "columns" });
  const { errors } = form.formState;

  return (
    <FieldSet>
      <FieldLegend variant="label">{t("table.columns")} *</FieldLegend>
      <FieldDescription>{t("table.columnsHint")}</FieldDescription>
      <div className="space-y-2">
        {columns.fields.map((f, i) => (
          <div key={f.id} className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{t("table.columnN", { n: i + 1 })}</span>
              <div className="flex gap-0.5">
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveUp")} disabled={i === 0} onClick={() => columns.move(i, i - 1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveDown")} disabled={i === columns.fields.length - 1} onClick={() => columns.move(i, i + 1)}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("table.removeColumn")} onClick={() => columns.remove(i)}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Input placeholder={t("table.columnLabel")} aria-label={t("table.columnLabel")} aria-invalid={Boolean(errors.columns?.[i]?.label)} {...form.register(`columns.${i}.label`)} />
                <FormFieldError error={errors.columns?.[i]?.label} />
              </div>
              <Input placeholder={t("table.columnLabelSw")} aria-label={t("table.columnLabelSw")} {...form.register(`columns.${i}.label_sw`)} />
              <Controller
                control={form.control}
                name={`columns.${i}.type`}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label={t("table.columnType")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TABLE_COLUMN_TYPES.map((ct) => (
                        <SelectItem key={ct} value={ct}>
                          {t(`table.types.${ct}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <Controller
                control={form.control}
                name={`columns.${i}.required`}
                render={({ field }) => (
                  <Field orientation="horizontal" className="items-center">
                    <Switch id={`col_req_${i}`} checked={field.value} onCheckedChange={field.onChange} />
                    <FieldLabel htmlFor={`col_req_${i}`}>{t("table.required")}</FieldLabel>
                  </Field>
                )}
              />
            </div>
            {types?.[i]?.type === "single_choice" ? (
              <Field data-invalid={Boolean(errors.columns?.[i]?.options)}>
                <Textarea rows={3} placeholder={t("table.optionsPlaceholder")} aria-label={t("table.options")} {...form.register(`columns.${i}.options`)} />
                {errors.columns?.[i]?.options ? <FormFieldError error={errors.columns?.[i]?.options} /> : <FieldDescription>{t("table.optionsHint")}</FieldDescription>}
              </Field>
            ) : null}
          </div>
        ))}
      </div>
      {errors.columns?.root || errors.columns?.message ? (
        <FormFieldError error={{ type: "custom", message: errors.columns?.root?.message ?? errors.columns?.message }} />
      ) : null}
      {columns.fields.length < TABLE_MAX_COLUMNS ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => columns.append({ id: "", label: "", label_sw: "", type: "text", required: false, options: "" })}
        >
          <Plus aria-hidden />
          {t("table.addColumn")}
        </Button>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.min)}>
          <FieldLabel htmlFor="q_min_rows">{t("table.minRows")}</FieldLabel>
          <Input id="q_min_rows" inputMode="numeric" aria-invalid={Boolean(errors.min)} {...form.register("min")} />
          <FormFieldError error={errors.min} />
        </Field>
        <Field data-invalid={Boolean(errors.max)}>
          <FieldLabel htmlFor="q_max_rows">{t("table.maxRows")}</FieldLabel>
          <Input id="q_max_rows" inputMode="numeric" placeholder="50" aria-invalid={Boolean(errors.max)} {...form.register("max")} />
          <FormFieldError error={errors.max} />
        </Field>
      </div>
    </FieldSet>
  );
}
