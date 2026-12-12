"use client";

import { useEffect, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useSession } from "@/components/providers/session-provider";
import type { IrrigationListRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { irrigationRunSchema, toNumber, type IrrigationMethod, type IrrigationRunInput } from "@/lib/validation";

const today = () => new Date().toISOString().slice(0, 10);
const empty = (): IrrigationRunInput => ({ done_on: today(), duration_minutes: "", volume_litres: "", notes: "" });

/** Records a watering on a schedule and lists the earlier ones. */
export function IrrigationRunsDialog({
  schedule,
  canRecord,
  onOpenChange,
}: {
  schedule: IrrigationListRow | null;
  canRecord: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [remove, setRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const open = schedule !== null;
  const form = useForm<IrrigationRunInput>({ resolver: zodResolver(irrigationRunSchema), defaultValues: empty() });
  const { errors } = form.formState;

  useEffect(() => {
    if (!schedule) return;
    form.reset({
      ...empty(),
      duration_minutes: schedule.duration_minutes ? String(schedule.duration_minutes) : "",
      volume_litres: schedule.volume_litres ? String(schedule.volume_litres) : "",
    });
  }, [schedule, form]);

  const runs = useQuery({
    queryKey: ["irrigation-runs", schedule?.id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("irrigation_runs")
        .select("id, done_on, duration_minutes, volume_litres, notes, created_by")
        .eq("schedule_id", schedule!.id!)
        .order("done_on", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["irrigation-runs"] });
    await queryClient.invalidateQueries({ queryKey: ["list"] });
    await queryClient.invalidateQueries({ queryKey: ["irrigation-kpis"] });
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const { error } = await createClient()
        .from("irrigation_runs")
        .insert({
          schedule_id: schedule!.id!,
          done_on: v.done_on,
          duration_minutes: toNumber(v.duration_minutes),
          volume_litres: toNumber(v.volume_litres),
          notes: v.notes || null,
        });
      if (error) return void toast.error(error.message);
      toast.success(t("irrigation.runRecorded"));
      await refresh();
      onOpenChange(false);
    }),
  );

  const doRemove = async () => {
    if (!remove) return;
    setRemoving(true);
    const { error } = await createClient().from("irrigation_runs").delete().eq("id", remove);
    setRemoving(false);
    if (error) return void toast.error(error.message);
    toast.success(t("irrigation.runDeleted"));
    setRemove(null);
    await refresh();
  };

  const day = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00`), { dateStyle: "medium" }) : "");

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("irrigation.runsTitle")}</DialogTitle>
            <DialogDescription>
              {schedule
                ? `${schedule.farm_code} - ${schedule.farmer_name}${schedule.village_name ? `, ${schedule.village_name}` : ""}. ${t(
                    `irrigation.methods.${(schedule.method ?? "other") as IrrigationMethod}`,
                  )}, ${t("irrigation.everyNDays", { count: schedule.every_days ?? 1 })}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {canRecord ? (
            <form id="irrigation-run-form" onSubmit={onSubmit} noValidate>
              <FieldGroup className="gap-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field data-invalid={Boolean(errors.done_on)}>
                    <FieldLabel htmlFor="r_date">{t("irrigation.fields.doneOn")} *</FieldLabel>
                    <Input id="r_date" type="date" max={today()} aria-invalid={Boolean(errors.done_on)} {...form.register("done_on")} />
                    <FormFieldError error={errors.done_on} />
                  </Field>
                  <Field data-invalid={Boolean(errors.duration_minutes)}>
                    <FieldLabel htmlFor="r_duration">{t("irrigation.fields.duration")}</FieldLabel>
                    <Input id="r_duration" inputMode="numeric" aria-invalid={Boolean(errors.duration_minutes)} {...form.register("duration_minutes")} />
                    <FormFieldError error={errors.duration_minutes} />
                  </Field>
                  <Field data-invalid={Boolean(errors.volume_litres)}>
                    <FieldLabel htmlFor="r_volume">{t("irrigation.fields.volume")}</FieldLabel>
                    <Input id="r_volume" inputMode="decimal" aria-invalid={Boolean(errors.volume_litres)} {...form.register("volume_litres")} />
                    <FormFieldError error={errors.volume_litres} />
                  </Field>
                </div>
                <Field data-invalid={Boolean(errors.notes)}>
                  <FieldLabel htmlFor="r_notes">{t("irrigation.fields.notes")}</FieldLabel>
                  <Textarea id="r_notes" rows={2} {...form.register("notes")} />
                  <FormFieldError error={errors.notes} />
                </Field>
              </FieldGroup>
            </form>
          ) : null}

          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("irrigation.history")}</h3>
            {runs.isLoading ? (
              <Spinner />
            ) : runs.data?.length ? (
              <ul className="divide-y rounded-lg border text-sm">
                {runs.data.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium tabular-nums">{day(r.done_on)}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {[
                          r.duration_minutes ? t("irrigation.minutes", { count: r.duration_minutes }) : null,
                          r.volume_litres ? `${format.number(Number(r.volume_litres))} L` : null,
                          r.notes,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    {canRecord && r.created_by === userId ? (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("irrigation.deleteRun")} onClick={() => setRemove(r.id)}>
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("irrigation.noRuns")}</p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              {canRecord ? t("common.cancel") : t("common.close")}
            </Button>
            {canRecord ? (
              <Button type="submit" form="irrigation-run-form" disabled={pending}>
                {pending ? <Spinner /> : null}
                {t("irrigation.recordRun")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={remove !== null}
        onOpenChange={(o) => !o && setRemove(null)}
        title={t("irrigation.deleteRunTitle")}
        description={t("irrigation.deleteRunText")}
        confirmLabel={t("common.delete")}
        destructive
        pending={removing}
        onConfirm={() => void doRemove()}
      />
    </>
  );
}
