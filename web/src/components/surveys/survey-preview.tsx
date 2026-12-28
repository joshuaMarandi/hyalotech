"use client";

import { useState } from "react";
import { Camera, MapPin, PenLine, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  RATING_DEFAULT_MAX,
  isVisible,
  localized,
  validateAnswers,
  type AnswerError,
  type Answers,
  type AnswerValue,
  type Question,
  type SurveyDefinition,
  choiceList,
} from "@/lib/survey/logic";
import { TableAnswerInput } from "./table-answer";

/** Try the questionnaire as a field officer would see it, with live conditions. */
export function SurveyPreviewSheet({
  open,
  onOpenChange,
  title,
  definition,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  definition: SurveyDefinition;
}) {
  const t = useTranslations();
  const [lang, setLang] = useState<"en" | "sw">("en");
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, AnswerError> | null>(null);

  const set = (id: string, value: AnswerValue | undefined) => {
    setAnswers((a) => ({ ...a, [id]: value }));
    if (errors) setErrors(validateAnswers(definition, { ...answers, [id]: value }).errors);
  };

  const check = () => setErrors(validateAnswers(definition, answers).errors);
  const errorCount = errors ? Object.keys(errors).length : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 data-[side=center]:max-w-[min(96vw,44rem)]">
        <SheetHeader className="border-b">
          <SheetTitle>{t("builder.previewTitle")}</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <ToggleGroup type="single" variant="outline" size="sm" value={lang} onValueChange={(v) => v && setLang(v as "en" | "sw")}>
              <ToggleGroupItem value="en">{t("language.en")}</ToggleGroupItem>
              <ToggleGroupItem value="sw">{t("language.sw")}</ToggleGroupItem>
            </ToggleGroup>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAnswers({});
                setErrors(null);
              }}
            >
              {t("builder.clearAnswers")}
            </Button>
          </div>
        </SheetHeader>
        <div className="flex-1 space-y-6 overflow-y-auto p-4">
          {definition.sections.map((section) => {
            const shown = section.questions.filter((q) => isVisible(definition, q, answers));
            if (shown.length === 0) return null;
            return (
              <FieldSet key={section.id}>
                <FieldLegend>{localized(section.title, section.title_sw, lang)}</FieldLegend>
                <FieldGroup className="gap-5">
                  {shown.map((q) => (
                    <PreviewQuestion key={q.id} question={q} lang={lang} value={answers[q.id]} error={errors?.[q.id]} onChange={(v) => set(q.id, v)} />
                  ))}
                </FieldGroup>
              </FieldSet>
            );
          })}
          {errors ? (
            errorCount ? (
              <Alert variant="destructive">
                <AlertTitle>{t("builder.previewErrors", { count: errorCount })}</AlertTitle>
              </Alert>
            ) : (
              <Alert>
                <AlertTitle>{t("builder.previewOk")}</AlertTitle>
                <AlertDescription>{t("builder.previewOkHint")}</AlertDescription>
              </Alert>
            )
          ) : null}
        </div>
        <div className="border-t p-4">
          <Button className="w-full" onClick={check}>
            {t("builder.checkAnswers")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function PreviewQuestion({
  question: q,
  lang,
  value,
  error,
  onChange,
}: {
  question: Question;
  lang: "en" | "sw";
  value: AnswerValue | undefined;
  error?: AnswerError;
  onChange: (v: AnswerValue | undefined) => void;
}) {
  const t = useTranslations();
  const id = `pv_${q.id}`;
  const label = localized(q.label, q.label_sw, lang);
  const help = q.help ? localized(q.help, q.help_sw, lang) : null;
  const optionLabel = (o: { label: string; label_sw?: string }) => localized(o.label, o.label_sw, lang);
  const errorText = error
    ? t(`answerErrors.${error}`, { min: q.min ?? 1, max: q.max ?? (q.type === "rating" ? RATING_DEFAULT_MAX : 0) })
    : null;

  let input: React.ReactNode;
  switch (q.type) {
    case "text":
      input = <Textarea id={id} rows={2} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} />;
      break;
    case "number":
      input = (
        <Input
          id={id}
          inputMode="decimal"
          value={typeof value === "number" ? String(value) : typeof value === "string" ? value : ""}
          onChange={(e) => {
            const raw = e.target.value.trim();
            onChange(raw === "" ? undefined : Number.isFinite(Number(raw)) ? Number(raw) : raw);
          }}
          aria-invalid={Boolean(error)}
        />
      );
      break;
    case "date":
      input = <Input id={id} type="date" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)} aria-invalid={Boolean(error)} />;
      break;
    case "single_choice":
      input = (
        <RadioGroup value={typeof value === "string" ? value : ""} onValueChange={onChange} aria-invalid={Boolean(error)}>
          {(q.options ?? []).map((o) => (
            <label key={o.value} className="flex items-center gap-3 text-sm">
              <RadioGroupItem value={o.value} />
              {optionLabel(o)}
            </label>
          ))}
        </RadioGroup>
      );
      break;
    case "multiple_choice": {
      const list = choiceList(value);
      input = (
        <div className="space-y-2">
          {(q.options ?? []).map((o) => (
            <label key={o.value} className="flex items-center gap-3 text-sm">
              <Checkbox
                checked={list.includes(o.value)}
                onCheckedChange={(on) => onChange(on === true ? [...list, o.value] : list.filter((x) => x !== o.value))}
              />
              {optionLabel(o)}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "yes_no":
      input = (
        <ToggleGroup
          type="single"
          variant="outline"
          value={value === true ? "yes" : value === false ? "no" : ""}
          onValueChange={(v) => onChange(v === "yes" ? true : v === "no" ? false : undefined)}
        >
          <ToggleGroupItem value="yes" className="min-w-20">
            {t("common.yes")}
          </ToggleGroupItem>
          <ToggleGroupItem value="no" className="min-w-20">
            {t("common.no")}
          </ToggleGroupItem>
        </ToggleGroup>
      );
      break;
    case "rating": {
      const max = q.max ?? RATING_DEFAULT_MAX;
      input = (
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-labelledby={`${id}_label`}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <Button
              key={n}
              type="button"
              variant="outline"
              size="icon"
              role="radio"
              aria-checked={value === n}
              aria-label={String(n)}
              className={cn(typeof value === "number" && n <= value && "border-accent text-accent")}
              onClick={() => onChange(value === n ? undefined : n)}
            >
              <Star aria-hidden className={cn(typeof value === "number" && n <= value && "fill-current")} />
            </Button>
          ))}
        </div>
      );
      break;
    }
    case "gps":
      input = (
        <Button type="button" variant="outline" onClick={() => onChange(value ? undefined : { lat: -7.68, lng: 36.03, accuracy: 5 })}>
          <MapPin aria-hidden />
          {value ? t("builder.previewGpsCaptured") : t("builder.previewGps")}
        </Button>
      );
      break;
    case "table":
      input = <TableAnswerInput question={q} value={value} onChange={onChange} />;
      break;
    case "photo":
    case "signature": {
      const Icon = q.type === "photo" ? Camera : PenLine;
      input = (
        <Button type="button" variant="outline" onClick={() => onChange(value ? undefined : "preview")}>
          <Icon aria-hidden />
          {value ? t("builder.previewMediaCaptured") : q.type === "photo" ? t("builder.previewPhoto") : t("builder.previewSignature")}
        </Button>
      );
      break;
    }
  }

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id} id={`${id}_label`}>
        {label}
        {q.required ? " *" : ""}
      </FieldLabel>
      {input}
      {help ? <FieldDescription>{help}</FieldDescription> : null}
      {errorText ? <FieldError>{errorText}</FieldError> : null}
    </Field>
  );
}
