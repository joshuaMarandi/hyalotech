"use client";

import { useEffect, useMemo } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSeparator, FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import {
  QUESTION_TYPES,
  conditionNeedsValue,
  conditionOpsFor,
  isChoice,
  type ConditionOp,
  type Question,
} from "@/lib/survey/logic";
import { msg, questionSchema, type QuestionInput } from "@/lib/validation";
import { optionValueFrom, questionToForm, questionTypeIcon } from "./question-types";
import { TableColumnsEditor } from "./table-columns-editor";

const NONE = "__none__";

/**
 * Create or edit one question. `earlier` holds the questions before this one:
 * only those can drive its condition, so conditions never point forward.
 */
export function QuestionSheet({
  open,
  onOpenChange,
  question,
  earlier,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  question: Question | null;
  earlier: Question[];
  onSave: (values: QuestionInput) => void;
}) {
  const t = useTranslations();
  const form = useForm<QuestionInput>({ resolver: zodResolver(questionSchema), defaultValues: questionToForm(null) });
  const options = useFieldArray({ control: form.control, name: "options" });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset(questionToForm(question));
  }, [open, question, form]);

  const type = useWatch({ control: form.control, name: "type" });
  const sourceId = useWatch({ control: form.control, name: "show_if_question" });
  const op = useWatch({ control: form.control, name: "show_if_op" });
  const source = useMemo(() => earlier.find((q) => q.id === sourceId), [earlier, sourceId]);
  const ops = source ? conditionOpsFor(source.type) : [];

  // Choice questions start with two empty options.
  useEffect(() => {
    if (isChoice(type) && options.fields.length === 0) {
      options.append([
        { value: "", label: "", label_sw: "" },
        { value: "", label: "", label_sw: "" },
      ]);
    }
  }, [type, options]);

  // Table questions start with one empty column.
  const columnCount = form.getValues("columns").length;
  useEffect(() => {
    if (type === "table" && columnCount === 0) form.setValue("columns", [{ id: "", label: "", label_sw: "", type: "text", required: false, options: "" }]);
  }, [type, columnCount, form]);

  const submit = form.handleSubmit((v) => {
    // Missing option values are generated from labels.
    const used = new Set<string>();
    const withValues = v.options.map((o) => {
      let value = o.value || optionValueFrom(o.label);
      let n = 2;
      while (used.has(value)) value = `${o.value || optionValueFrom(o.label)}_${n++}`;
      used.add(value);
      return { ...o, value };
    });
    const values = { ...v, options: isChoice(v.type) ? withValues : [], columns: v.type === "table" ? v.columns : [] };
    if (values.show_if_question && source) {
      if (!conditionOpsFor(source.type).includes(values.show_if_op)) {
        form.setError("show_if_op", { message: msg("conditionValue") });
        return;
      }
      if (conditionNeedsValue(values.show_if_op) && !values.show_if_value) {
        form.setError("show_if_value", { message: msg("conditionValue") });
        return;
      }
    }
    onSave(values);
  });

  const conditionValueInput = () => {
    if (!source || !conditionNeedsValue(op)) return null;
    if (isChoice(source.type) || source.type === "yes_no") {
      const choices =
        source.type === "yes_no"
          ? [
              { value: "true", label: t("common.yes") },
              { value: "false", label: t("common.no") },
            ]
          : (source.options ?? []).map((o) => ({ value: o.value, label: o.label }));
      return (
        <Controller
          control={form.control}
          name="show_if_value"
          render={({ field }) => (
            <Select value={field.value || undefined} onValueChange={field.onChange}>
              <SelectTrigger className="w-full" aria-label={t("builder.conditionValue")} aria-invalid={Boolean(errors.show_if_value)}>
                <SelectValue placeholder={t("common.select")} />
              </SelectTrigger>
              <SelectContent>
                {choices.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      );
    }
    return (
      <Input
        inputMode="decimal"
        aria-label={t("builder.conditionValue")}
        aria-invalid={Boolean(errors.show_if_value)}
        {...form.register("show_if_value")}
      />
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 data-[side=center]:max-w-[min(96vw,48rem)]">
        <SheetHeader className="border-b">
          <SheetTitle>{question ? t("builder.editQuestion") : t("builder.addQuestion")}</SheetTitle>
          <SheetDescription>{t("builder.questionDescription")}</SheetDescription>
        </SheetHeader>
        <form id="question-form" onSubmit={submit} noValidate className="flex-1 overflow-y-auto p-4">
          <FieldGroup className="gap-4">
            <Controller
              control={form.control}
              name="type"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="q_type">{t("builder.fields.type")}</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="q_type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {QUESTION_TYPES.map((qt) => {
                        const Icon = questionTypeIcon[qt];
                        return (
                          <SelectItem key={qt} value={qt}>
                            <Icon aria-hidden />
                            {t(`questionTypes.${qt}`)}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <FieldDescription>{t(`questionTypeHints.${field.value}`)}</FieldDescription>
                </Field>
              )}
            />
            <Field data-invalid={Boolean(errors.label)}>
              <FieldLabel htmlFor="q_label">{t("builder.fields.label")} *</FieldLabel>
              <Textarea id="q_label" rows={2} aria-invalid={Boolean(errors.label)} {...form.register("label")} />
              <FormFieldError error={errors.label} />
            </Field>
            <Field data-invalid={Boolean(errors.label_sw)}>
              <FieldLabel htmlFor="q_label_sw">{t("builder.fields.labelSw")}</FieldLabel>
              <Textarea id="q_label_sw" rows={2} aria-invalid={Boolean(errors.label_sw)} {...form.register("label_sw")} />
              {errors.label_sw ? <FormFieldError error={errors.label_sw} /> : <FieldDescription>{t("surveys.swahiliHint")}</FieldDescription>}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.help)}>
                <FieldLabel htmlFor="q_help">{t("builder.fields.help")}</FieldLabel>
                <Input id="q_help" aria-invalid={Boolean(errors.help)} {...form.register("help")} />
                <FormFieldError error={errors.help} />
              </Field>
              <Field data-invalid={Boolean(errors.help_sw)}>
                <FieldLabel htmlFor="q_help_sw">{t("builder.fields.helpSw")}</FieldLabel>
                <Input id="q_help_sw" aria-invalid={Boolean(errors.help_sw)} {...form.register("help_sw")} />
                <FormFieldError error={errors.help_sw} />
              </Field>
            </div>
            <Controller
              control={form.control}
              name="required"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border p-3">
                  <FieldContent>
                    <FieldLabel htmlFor="q_required">{t("builder.fields.required")}</FieldLabel>
                    <FieldDescription>{t("builder.requiredHint")}</FieldDescription>
                  </FieldContent>
                  <Switch id="q_required" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />

            {isChoice(type) ? (
              <FieldSet>
                <FieldLegend variant="label">{t("builder.fields.options")} *</FieldLegend>
                <FieldDescription>{t("builder.optionsHint")}</FieldDescription>
                <div className="space-y-2">
                  {options.fields.map((f, i) => (
                    <div key={f.id} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_8rem_auto]">
                      <div>
                        <Input
                          placeholder={t("builder.optionLabel")}
                          aria-label={t("builder.optionLabel")}
                          aria-invalid={Boolean(errors.options?.[i]?.label)}
                          {...form.register(`options.${i}.label`)}
                        />
                        <FormFieldError error={errors.options?.[i]?.label} />
                      </div>
                      <Input placeholder={t("builder.optionLabelSw")} aria-label={t("builder.optionLabelSw")} {...form.register(`options.${i}.label_sw`)} />
                      <div className="col-span-2 sm:col-span-1">
                        <Input
                          className="font-mono text-xs"
                          placeholder={t("builder.optionValue")}
                          aria-label={t("builder.optionValue")}
                          aria-invalid={Boolean(errors.options?.[i]?.value)}
                          {...form.register(`options.${i}.value`)}
                        />
                        <FormFieldError error={errors.options?.[i]?.value} />
                      </div>
                      <div className="row-start-1 flex gap-0.5 sm:row-start-auto" style={{ gridColumn: "-2 / -1" }}>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("builder.moveUp")} disabled={i === 0} onClick={() => options.move(i, i - 1)}>
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("builder.moveDown")}
                          disabled={i === options.fields.length - 1}
                          onClick={() => options.move(i, i + 1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("builder.removeOption")} onClick={() => options.remove(i)}>
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {errors.options?.root || errors.options?.message ? (
                  <FormFieldError error={{ type: "custom", message: errors.options?.root?.message ?? errors.options?.message }} />
                ) : null}
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => options.append({ value: "", label: "", label_sw: "" })}>
                  <Plus aria-hidden />
                  {t("builder.addOption")}
                </Button>
              </FieldSet>
            ) : null}

            {type === "table" ? <TableColumnsEditor form={form} /> : null}

            {type === "number" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.min)}>
                  <FieldLabel htmlFor="q_min">{t("builder.fields.min")}</FieldLabel>
                  <Input id="q_min" inputMode="decimal" aria-invalid={Boolean(errors.min)} {...form.register("min")} />
                  <FormFieldError error={errors.min} />
                </Field>
                <Field data-invalid={Boolean(errors.max)}>
                  <FieldLabel htmlFor="q_max">{t("builder.fields.max")}</FieldLabel>
                  <Input id="q_max" inputMode="decimal" aria-invalid={Boolean(errors.max)} {...form.register("max")} />
                  <FormFieldError error={errors.max} />
                </Field>
              </div>
            ) : null}
            {type === "text" || type === "rating" ? (
              <Field data-invalid={Boolean(errors.max)}>
                <FieldLabel htmlFor="q_max">{type === "text" ? t("builder.fields.maxLength") : t("builder.fields.scale")}</FieldLabel>
                <Input id="q_max" inputMode="numeric" placeholder={type === "text" ? "2000" : "5"} aria-invalid={Boolean(errors.max)} {...form.register("max")} />
                {errors.max ? <FormFieldError error={errors.max} /> : <FieldDescription>{type === "text" ? t("builder.maxLengthHint") : t("builder.scaleHint")}</FieldDescription>}
              </Field>
            ) : null}

            <FieldSeparator />
            <FieldSet>
              <FieldLegend variant="label">{t("builder.condition")}</FieldLegend>
              <FieldDescription>{earlier.length ? t("builder.conditionHint") : t("builder.conditionNone")}</FieldDescription>
              {earlier.length ? (
                <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
                  <Controller
                    control={form.control}
                    name="show_if_question"
                    render={({ field }) => (
                      <Select
                        value={field.value || NONE}
                        onValueChange={(v) => {
                          field.onChange(v === NONE ? "" : v);
                          const next = earlier.find((q) => q.id === v);
                          if (next) form.setValue("show_if_op", conditionOpsFor(next.type)[0] as ConditionOp);
                          form.setValue("show_if_value", "");
                        }}
                      >
                        <SelectTrigger className="w-full" aria-label={t("builder.conditionQuestion")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t("builder.alwaysShow")}</SelectItem>
                          {earlier.map((q, i) => (
                            <SelectItem key={q.id} value={q.id}>
                              {i + 1}. {q.label.length > 60 ? `${q.label.slice(0, 60)}...` : q.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {source ? (
                    <Controller
                      control={form.control}
                      name="show_if_op"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full" aria-label={t("builder.conditionOp")} aria-invalid={Boolean(errors.show_if_op)}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ops.map((o) => (
                              <SelectItem key={o} value={o}>
                                {t(`conditionOps.${o}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  ) : null}
                  {source && conditionNeedsValue(op) ? <div className="sm:col-span-2">{conditionValueInput()}</div> : null}
                </div>
              ) : null}
              <FormFieldError error={errors.show_if_op ?? errors.show_if_value} />
            </FieldSet>
          </FieldGroup>
        </form>
        <SheetFooter className="flex-row justify-end border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="question-form">
            {question ? t("builder.applyChanges") : t("builder.addQuestion")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
