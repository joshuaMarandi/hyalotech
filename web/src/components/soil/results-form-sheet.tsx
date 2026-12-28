"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import type { SoilResultRow } from "./soil-report";
import { useParameterName, useResultValues, useSoilParameters, type SoilParameter } from "./soil-data";

const GROUPS = ["nutrient", "property", "description"] as const;
const NONE = "__none__";

type Header = { analysed_on: string; lab_reference: string; method_notes: string };

/** Turns "1,5" or " 2.40 " into a number; empty is null; anything else is NaN. */
function parse(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
}

/**
 * Enter or correct the lab values of one sample: every active parameter, a
 * blank field means "Not measured". Saving moves the sample to Results uploaded.
 */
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
  const name = useParameterName();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const params = useSoilParameters();
  const existing = useResultValues(open ? sample.id : null);
  const [values, setValues] = useState<Record<number, string>>({});
  const [header, setHeader] = useState<Header>({ analysed_on: "", lab_reference: "", method_notes: "" });
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open || !existing.data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the saved values each time the sheet opens
    setValues(Object.fromEntries(existing.data.map((v) => [v.parameter_id, v.value_num !== null ? String(Number(v.value_num)) : (v.value_text ?? "")])));
    setHeader({
      analysed_on: result?.analysed_on ?? new Date().toISOString().slice(0, 10),
      lab_reference: result?.lab_reference ?? "",
      method_notes: result?.method_notes ?? "",
    });
    setTouched(false);
  }, [open, existing.data, result]);

  const errors = useMemo(() => {
    const out: Record<number, string> = {};
    for (const p of params.data ?? []) {
      if (p.kind !== "numeric") continue;
      const n = parse(values[p.id] ?? "");
      if (n === null) continue;
      if (Number.isNaN(n)) out[p.id] = t("soil.values.notNumber");
      else if ((p.min_value !== null && n < p.min_value) || (p.max_value !== null && n > p.max_value))
        out[p.id] = t("soil.values.outOfRange", { min: p.min_value ?? "-", max: p.max_value ?? "-" });
    }
    return out;
  }, [params.data, values, t]);

  const save = () => {
    setTouched(true);
    if (Object.keys(errors).length > 0) return void toast.error(t("soil.values.fixErrors"));
    startTransition(async () => {
      const db = createClient();
      const row = {
        sample_id: sample.id,
        analysed_on: header.analysed_on || null,
        lab_reference: header.lab_reference.trim() || null,
        method_notes: header.method_notes.trim() || null,
      };
      const head = result ? await db.from("soil_results").update(row).eq("id", result.id) : await db.from("soil_results").insert(row);
      if (head.error) return void toast.error(head.error.message);

      const upserts: { sample_id: string; parameter_id: number; value_num: number | null; value_text: string | null }[] = [];
      const cleared: number[] = [];
      for (const p of params.data ?? []) {
        const raw = (values[p.id] ?? "").trim();
        if (!raw) {
          if (existing.data?.some((v) => v.parameter_id === p.id)) cleared.push(p.id);
          continue;
        }
        upserts.push(
          p.kind === "numeric"
            ? { sample_id: sample.id, parameter_id: p.id, value_num: parse(raw), value_text: null }
            : { sample_id: sample.id, parameter_id: p.id, value_num: null, value_text: raw },
        );
      }
      if (upserts.length) {
        const { error } = await db.from("soil_result_values").upsert(upserts, { onConflict: "sample_id,parameter_id" });
        if (error) return void toast.error(error.message);
      }
      if (cleared.length) {
        const { error } = await db.from("soil_result_values").delete().eq("sample_id", sample.id).in("parameter_id", cleared);
        if (error) return void toast.error(error.message);
      }
      toast.success(t("soil.resultsSaved", { code: sample.sample_code }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["soil-values", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["soil-result", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["sample", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["list"] }),
      ]);
      onOpenChange(false);
    });
  };

  const field = (p: SoilParameter) => {
    const id = `rv_${p.id}`;
    const error = touched || values[p.id] ? errors[p.id] : undefined;
    if (p.kind === "text" && p.options.length > 0) {
      return (
        <Field key={p.id}>
          <FieldLabel htmlFor={id}>{name(p)}</FieldLabel>
          <Select value={values[p.id] || NONE} onValueChange={(v) => setValues((s) => ({ ...s, [p.id]: v === NONE ? "" : v }))}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("soil.values.notMeasured")}</SelectItem>
              {p.options.map((o) => (
                <SelectItem key={o} value={o}>
                  {t.has(`soil.options.${o}` as "soil.options.loam") ? t(`soil.options.${o}` as "soil.options.loam") : o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      );
    }
    return (
      <Field key={p.id} data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id}>
          {name(p)}
          {p.unit ? <span className="font-normal text-muted-foreground"> ({p.unit})</span> : null}
        </FieldLabel>
        <Input
          id={id}
          inputMode={p.kind === "numeric" ? "decimal" : "text"}
          placeholder={t("soil.values.notMeasured")}
          aria-invalid={Boolean(error)}
          value={values[p.id] ?? ""}
          onChange={(e) => setValues((s) => ({ ...s, [p.id]: e.target.value }))}
        />
        {error ? <FieldError>{error}</FieldError> : null}
      </Field>
    );
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{result ? t("soil.editResults") : t("soil.enterResults")}</SheetTitle>
          <SheetDescription className="font-mono text-xs">{sample.sample_code}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <form
            id="results-form"
            noValidate
            className="space-y-6 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <p className="text-sm text-muted-foreground">{t("soil.values.blankHint")}</p>
            {params.isPending || (open && existing.isPending) ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              GROUPS.map((g) => {
                const list = (params.data ?? []).filter((p) => p.report_group === g);
                if (!list.length) return null;
                return (
                  <FieldSet key={g}>
                    <FieldLegend>{t(`soil.values.group.${g}`)}</FieldLegend>
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">{list.map(field)}</div>
                  </FieldSet>
                );
              })
            )}
            <FieldSet>
              <FieldLegend>{t("soil.values.group.lab")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="r_analysed_on">{t("soil.fields.analysedOn")}</FieldLabel>
                  <Input id="r_analysed_on" type="date" value={header.analysed_on} onChange={(e) => setHeader((h) => ({ ...h, analysed_on: e.target.value }))} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="r_lab_reference">{t("soil.fields.labReference")}</FieldLabel>
                  <Input id="r_lab_reference" maxLength={60} value={header.lab_reference} onChange={(e) => setHeader((h) => ({ ...h, lab_reference: e.target.value }))} />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="r_method_notes">{t("soil.fields.methodNotes")}</FieldLabel>
                <Textarea id="r_method_notes" rows={3} maxLength={1000} value={header.method_notes} onChange={(e) => setHeader((h) => ({ ...h, method_notes: e.target.value }))} />
                <FieldDescription>{t("soil.values.methodHint")}</FieldDescription>
              </Field>
            </FieldSet>
          </form>
        </ScrollArea>
        <SheetFooter className="flex-row justify-end border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="results-form" disabled={pending || params.isPending}>
            {pending ? t("common.saving") : t("soil.saveResults")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
