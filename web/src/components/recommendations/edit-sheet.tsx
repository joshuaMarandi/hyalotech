"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import type { Json, Tables } from "@/lib/database.types";
import { dueDate } from "@/lib/soil/engine";
import { msg } from "@/lib/validation";

type Item = Tables<"recommendation_items">;

const schema = z.object({
  explanation: z.string().trim().min(1, msg("required")).max(8000, msg("maxLength", { max: 8000 })),
  items: z.array(
    z.object({
      id: z.string(),
      rate_per_ha: z.string().trim().refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100000, msg("number")),
      day_offset: z.string().trim().refine((v) => Number.isInteger(Number(v)) && Number(v) >= -120 && Number(v) <= 365, msg("between", { min: -120, max: 365 })),
    }),
  ),
});

type Values = z.infer<typeof schema>;

/**
 * Agronomist edits before approval: rates, timing and the farmer text.
 * Every change is kept in the review trail.
 */
export function RecEditSheet({
  rec,
  items,
  open,
  onOpenChange,
}: {
  rec: { id: string; rec_code: string; explanation: string; area_ha: number; planting_date: string };
  items: Item[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const toValues = (): Values => ({
    explanation: rec.explanation,
    items: items.map((i) => ({ id: i.id, rate_per_ha: String(i.rate_per_ha), day_offset: String(i.day_offset) })),
  });
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues() });
  const { fields } = useFieldArray({ control: form.control, name: "items", keyName: "key" });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset(toValues());
    // toValues reads the props this effect lists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rec.id, items]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const db = createClient();
      const changes: Record<string, { from: Json; to: Json }> = {};
      for (const row of v.items) {
        const before = items.find((i) => i.id === row.id);
        if (!before) continue;
        const rate = Number(row.rate_per_ha);
        const day = Number(row.day_offset);
        if (rate === Number(before.rate_per_ha) && day === before.day_offset) continue;
        const total = Math.round(rate * rec.area_ha * 100) / 100;
        const { error } = await db.from("recommendation_items").update({ rate_per_ha: rate, total_quantity: total, day_offset: day }).eq("id", row.id);
        if (error) return void toast.error(error.message);
        if (day !== before.day_offset) {
          const { error: calError } = await db.from("application_calendar").update({ due_on: dueDate(rec.planting_date, day) }).eq("item_id", row.id);
          if (calError) return void toast.error(calError.message);
        }
        changes[before.product_name] = {
          from: { rate_per_ha: before.rate_per_ha, day_offset: before.day_offset },
          to: { rate_per_ha: rate, day_offset: day },
        };
      }
      if (v.explanation !== rec.explanation) {
        const { error } = await db.from("recommendations").update({ explanation: v.explanation }).eq("id", rec.id);
        if (error) return void toast.error(error.message);
        changes.explanation = { from: rec.explanation.length, to: v.explanation.length };
      }
      if (Object.keys(changes).length) {
        // reviewer_id defaults to the signed-in user.
        await db.from("recommendation_reviews").insert({ recommendation_id: rec.id, action: "edited", changes: changes as Json });
      }
      toast.success(t("common.saved"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recommendation", rec.id] }),
        queryClient.invalidateQueries({ queryKey: ["rec-items", rec.id] }),
        queryClient.invalidateQueries({ queryKey: ["rec-reviews", rec.id] }),
      ]);
      onOpenChange(false);
    }),
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{t("recs.editTitle")}</SheetTitle>
          <SheetDescription className="font-mono text-xs">{rec.rec_code}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <form id="rec-edit-form" onSubmit={onSubmit} noValidate className="space-y-6 p-6">
            {fields.length ? (
              <FieldSet>
                <FieldLegend>{t("recs.tabs.plan")}</FieldLegend>
                <FieldDescription>{t("recs.editPlanHint")}</FieldDescription>
                <div className="space-y-3">
                  {fields.map((f, idx) => {
                    const item = items.find((i) => i.id === f.id);
                    const e = errors.items?.[idx];
                    return (
                      <div key={f.key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_8rem_8rem]">
                        <div className="text-sm">
                          <div className="font-medium">{item?.product_name}</div>
                          <div className="text-muted-foreground">{item ? t(`products.stages.${item.stage as "planting"}`) : null}</div>
                        </div>
                        <Field data-invalid={Boolean(e?.rate_per_ha)}>
                          <FieldLabel htmlFor={`e_rate_${idx}`} className="text-xs">
                            {t("recs.fields.ratePerHa", { unit: item?.unit ?? "kg" })}
                          </FieldLabel>
                          <Input id={`e_rate_${idx}`} inputMode="decimal" aria-invalid={Boolean(e?.rate_per_ha)} {...form.register(`items.${idx}.rate_per_ha`)} />
                          <FormFieldError error={e?.rate_per_ha} />
                        </Field>
                        <Field data-invalid={Boolean(e?.day_offset)}>
                          <FieldLabel htmlFor={`e_day_${idx}`} className="text-xs">
                            {t("recs.fields.dayOffset")}
                          </FieldLabel>
                          <Input id={`e_day_${idx}`} inputMode="numeric" aria-invalid={Boolean(e?.day_offset)} {...form.register(`items.${idx}.day_offset`)} />
                          <FormFieldError error={e?.day_offset} />
                        </Field>
                      </div>
                    );
                  })}
                </div>
              </FieldSet>
            ) : null}
            <Field data-invalid={Boolean(errors.explanation)}>
              <FieldLabel htmlFor="e_explanation">{t("recs.fields.explanation")} *</FieldLabel>
              <Textarea id="e_explanation" rows={14} aria-invalid={Boolean(errors.explanation)} {...form.register("explanation")} />
              <FormFieldError error={errors.explanation} />
            </Field>
          </form>
        </ScrollArea>
        <SheetFooter className="flex-row justify-end border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="rec-edit-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
