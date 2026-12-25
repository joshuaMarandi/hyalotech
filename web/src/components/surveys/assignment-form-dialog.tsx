"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useOfficersWithRegion, useRegions, useSurveyOptions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { AssignmentListRow } from "@/lib/datasets";
import {
  assignmentEditSchema,
  assignmentSchema,
  type AssignmentEditInput,
  type AssignmentInput,
} from "@/lib/validation";

const ALL_REGIONS = "all";

const emptyCreate: AssignmentInput = {
  kind: "survey",
  survey_id: "",
  region_id: null,
  officer_ids: [],
  farmer_id: "",
  due_on: "",
  target_count: "",
  notes: "",
};

/** Assign a published survey, or a farmer visit, to one or more field officers. */
export function AssignmentFormDialog({
  open,
  onOpenChange,
  surveyId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Preselected survey (from the surveys list) */
  surveyId?: string | null;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const surveys = useSurveyOptions(true);
  const regions = useRegions();
  const officers = useOfficersWithRegion(open);
  const form = useForm<AssignmentInput>({ resolver: zodResolver(assignmentSchema), defaultValues: emptyCreate });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset({ ...emptyCreate, survey_id: surveyId ?? "" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the picked farmer each time the dialog opens
    setFarmer(null);
  }, [open, surveyId, form]);

  const kind = useWatch({ control: form.control, name: "kind" });
  const regionId = useWatch({ control: form.control, name: "region_id" });
  const selected = useWatch({ control: form.control, name: "officer_ids" });
  const inRegion = useMemo(
    () => (officers.data ?? []).filter((o) => regionId === null || o.regionId === regionId),
    [officers.data, regionId],
  );
  const allSelected = inRegion.length > 0 && inRegion.every((o) => selected.includes(o.id));

  const toggleOfficer = (id: string, on: boolean) =>
    form.setValue("officer_ids", on ? [...selected, id] : selected.filter((x) => x !== id), { shouldValidate: form.formState.isSubmitted });

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const rows = v.officer_ids.map((officer_id) => ({
        kind: v.kind,
        survey_id: v.survey_id || null,
        officer_id,
        farmer_id: v.kind === "visit" ? v.farmer_id : null,
        due_on: v.due_on || null,
        target_count: v.kind === "survey" && v.target_count ? Number(v.target_count) : null,
        notes: v.notes || null,
      }));
      const { error } = await createClient().from("survey_assignments").insert(rows);
      if (error) return void toast.error(error.message);
      toast.success(t("assignments.created", { count: rows.length }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("assignments.addTitle")}</DialogTitle>
          <DialogDescription>{t("assignments.addDescription")}</DialogDescription>
        </DialogHeader>
        <form id="assignment-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Controller
              control={form.control}
              name="kind"
              render={({ field }) => (
                <Field>
                  <FieldLabel>{t("assignments.fields.kind")}</FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={field.value}
                    onValueChange={(v) => v && field.onChange(v)}
                    className="w-full"
                  >
                    <ToggleGroupItem value="survey" className="flex-1">
                      {t("assignments.kind.survey")}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="visit" className="flex-1">
                      {t("assignments.kind.visit")}
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <FieldDescription>{kind === "survey" ? t("assignments.kindSurveyHint") : t("assignments.kindVisitHint")}</FieldDescription>
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="survey_id"
              render={({ field }) => (
                <Field data-invalid={Boolean(errors.survey_id)}>
                  <FieldLabel htmlFor="a_survey">
                    {t("assignments.fields.survey")}
                    {kind === "survey" ? " *" : ""}
                  </FieldLabel>
                  <Select value={field.value || undefined} onValueChange={field.onChange}>
                    <SelectTrigger id="a_survey" className="w-full" aria-invalid={Boolean(errors.survey_id)}>
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(surveys.data ?? []).map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.survey_id ? (
                    <FormFieldError error={errors.survey_id} />
                  ) : kind === "visit" ? (
                    <FieldDescription>{t("assignments.visitSurveyHint")}</FieldDescription>
                  ) : null}
                </Field>
              )}
            />
            {kind === "visit" ? (
              <Field data-invalid={Boolean(errors.farmer_id)}>
                <FieldLabel htmlFor="a_farmer">{t("assignments.fields.farmer")} *</FieldLabel>
                <FarmerPicker
                  id="a_farmer"
                  value={farmer}
                  invalid={Boolean(errors.farmer_id)}
                  onChange={(f) => {
                    setFarmer(f);
                    form.setValue("farmer_id", f?.id ?? "", { shouldValidate: form.formState.isSubmitted });
                  }}
                />
                <FormFieldError error={errors.farmer_id} />
              </Field>
            ) : null}

            <Field data-invalid={Boolean(errors.officer_ids)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FieldLabel>{t("assignments.fields.officers")} *</FieldLabel>
                <Select
                  value={regionId === null ? ALL_REGIONS : String(regionId)}
                  onValueChange={(v) => form.setValue("region_id", v === ALL_REGIONS ? null : Number(v))}
                >
                  <SelectTrigger size="sm" className="w-48" aria-label={t("geo.region")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_REGIONS}>{t("users.allRegions")}</SelectItem>
                    {(regions.data ?? []).map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-lg border">
                <label className="flex items-center gap-3 border-b px-3 py-2 text-sm font-medium">
                  <Checkbox
                    checked={allSelected}
                    disabled={inRegion.length === 0}
                    onCheckedChange={(on) =>
                      form.setValue(
                        "officer_ids",
                        on === true
                          ? Array.from(new Set([...selected, ...inRegion.map((o) => o.id)]))
                          : selected.filter((id) => !inRegion.some((o) => o.id === id)),
                        { shouldValidate: form.formState.isSubmitted },
                      )
                    }
                  />
                  {t("assignments.selectAllShown", { count: inRegion.length })}
                </label>
                <ScrollArea className="h-48">
                  {officers.isPending ? (
                    <div className="flex justify-center p-4">
                      <Spinner />
                    </div>
                  ) : inRegion.length === 0 ? (
                    <p className="p-3 text-sm text-muted-foreground">{t("assignments.noOfficers")}</p>
                  ) : (
                    inRegion.map((o) => (
                      <label key={o.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                        <Checkbox checked={selected.includes(o.id)} onCheckedChange={(on) => toggleOfficer(o.id, on === true)} />
                        <span className="flex-1">{o.name}</span>
                        <span className="text-xs text-muted-foreground">{o.regionName ?? "-"}</span>
                      </label>
                    ))
                  )}
                </ScrollArea>
              </div>
              {errors.officer_ids ? (
                <FormFieldError error={{ type: "custom", message: errors.officer_ids.message }} />
              ) : (
                <FieldDescription>{t("assignments.officersHint", { count: selected.length })}</FieldDescription>
              )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.due_on)}>
                <FieldLabel htmlFor="a_due">{t("assignments.fields.dueOn")}</FieldLabel>
                <Input id="a_due" type="date" aria-invalid={Boolean(errors.due_on)} {...form.register("due_on")} />
                <FormFieldError error={errors.due_on} />
              </Field>
              {kind === "survey" ? (
                <Field data-invalid={Boolean(errors.target_count)}>
                  <FieldLabel htmlFor="a_target">{t("assignments.fields.target")}</FieldLabel>
                  <Input id="a_target" inputMode="numeric" aria-invalid={Boolean(errors.target_count)} {...form.register("target_count")} />
                  {errors.target_count ? <FormFieldError error={errors.target_count} /> : <FieldDescription>{t("assignments.targetHint")}</FieldDescription>}
                </Field>
              ) : null}
            </div>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="a_notes">{t("assignments.fields.notes")}</FieldLabel>
              <Textarea id="a_notes" rows={2} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="assignment-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("assignments.assign", { count: selected.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Change due date, target, notes or status of one assignment. */
export function AssignmentEditDialog({
  open,
  onOpenChange,
  assignment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assignment: AssignmentListRow | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<AssignmentEditInput>({
    resolver: zodResolver(assignmentEditSchema),
    defaultValues: { due_on: "", target_count: "", notes: "", status: "pending" },
  });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open || !assignment) return;
    form.reset({
      due_on: assignment.due_on ?? "",
      target_count: assignment.target_count ? String(assignment.target_count) : "",
      notes: assignment.notes ?? "",
      status: (assignment.status ?? "pending") as AssignmentEditInput["status"],
    });
  }, [open, assignment, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!assignment?.id) return;
      const { error } = await createClient()
        .from("survey_assignments")
        .update({
          due_on: v.due_on || null,
          target_count: assignment.kind === "survey" && v.target_count ? Number(v.target_count) : null,
          notes: v.notes || null,
          status: v.status,
        })
        .eq("id", assignment.id);
      if (error) return void toast.error(error.message);
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  const surveyTitle = locale === "sw" && assignment?.survey_title_sw ? assignment.survey_title_sw : assignment?.survey_title;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("assignments.editTitle")}</DialogTitle>
          <DialogDescription>
            {[surveyTitle, assignment?.officer_name, assignment?.farmer_name].filter(Boolean).join(" - ")}
          </DialogDescription>
        </DialogHeader>
        <form id="assignment-edit-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.due_on)}>
                <FieldLabel htmlFor="ae_due">{t("assignments.fields.dueOn")}</FieldLabel>
                <Input id="ae_due" type="date" aria-invalid={Boolean(errors.due_on)} {...form.register("due_on")} />
                <FormFieldError error={errors.due_on} />
              </Field>
              {assignment?.kind === "survey" ? (
                <Field data-invalid={Boolean(errors.target_count)}>
                  <FieldLabel htmlFor="ae_target">{t("assignments.fields.target")}</FieldLabel>
                  <Input id="ae_target" inputMode="numeric" aria-invalid={Boolean(errors.target_count)} {...form.register("target_count")} />
                  <FormFieldError error={errors.target_count} />
                </Field>
              ) : null}
            </div>
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="ae_status">{t("assignments.fields.status")}</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="ae_status" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["pending", "in_progress", "completed", "cancelled"] as const).map((s) => (
                        <SelectItem key={s} value={s}>
                          {t(`assignments.status.${s}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="ae_notes">{t("assignments.fields.notes")}</FieldLabel>
              <Textarea id="ae_notes" rows={2} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="assignment-edit-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
