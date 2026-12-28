"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropNames } from "@/hooks/use-reference";
import type { IrrigationListRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { useFormatArea } from "@/components/shared/area-value";
import {
  IRRIGATION_METHODS,
  IRRIGATION_STATUSES,
  irrigationSchema,
  toNumber,
  WATER_SOURCES,
  type IrrigationInput,
  type IrrigationMethod,
  type IrrigationStatus,
} from "@/lib/validation";

const NONE = "none";
const today = () => new Date().toISOString().slice(0, 10);
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
const empty = (): IrrigationInput => ({
  farm_id: "",
  provider_id: "",
  method: "drip",
  water_source: "",
  starts_on: today(),
  ends_on: "",
  every_days: "3",
  duration_minutes: "",
  volume_litres: "",
  status: "active",
  notes: "",
});

/** Adds or edits an irrigation schedule and gives it to a service provider. */
export function IrrigationFormDialog({
  open,
  schedule,
  onOpenChange,
}: {
  open: boolean;
  schedule: IrrigationListRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const formatArea = useFormatArea();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const form = useForm<IrrigationInput>({ resolver: zodResolver(irrigationSchema), defaultValues: empty() });
  const { errors } = form.formState;
  const editing = Boolean(schedule);

  // Reset the picked farmer while rendering when the dialog opens.
  const [openedFor, setOpenedFor] = useState<{ open: boolean; schedule: IrrigationListRow | null }>({ open: false, schedule: null });
  if (open && (!openedFor.open || openedFor.schedule !== schedule)) {
    setOpenedFor({ open, schedule });
    setFarmer(
      schedule
        ? { id: schedule.farmer_id ?? "", farmer_code: schedule.farmer_code ?? "", full_name: schedule.farmer_name ?? "", village_name: schedule.village_name }
        : null,
    );
  } else if (!open && openedFor.open) {
    setOpenedFor({ open: false, schedule: null });
  }

  useEffect(() => {
    if (!open) return;
    form.reset(
      schedule
        ? {
            farm_id: schedule.farm_id ?? "",
            provider_id: schedule.provider_id ?? "",
            method: (schedule.method as IrrigationMethod) ?? "drip",
            water_source: schedule.water_source ?? "",
            starts_on: schedule.starts_on ?? today(),
            ends_on: schedule.ends_on ?? "",
            every_days: str(schedule.every_days),
            duration_minutes: str(schedule.duration_minutes),
            volume_litres: str(schedule.volume_litres),
            status: (schedule.status as IrrigationStatus) ?? "active",
            notes: schedule.notes ?? "",
          }
        : empty(),
    );
  }, [open, schedule, form]);

  const farms = useQuery({
    queryKey: ["farmer-farms", farmer?.id],
    enabled: Boolean(farmer?.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farm_plots")
        .select("id, farm_code, name, crop, size_ha")
        .eq("farmer_id", farmer!.id)
        .is("deleted_at", null)
        .order("farm_code");
      if (error) throw error;
      return data;
    },
  });

  const providers = useQuery({
    queryKey: ["irrigation-providers"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("irrigation_providers");
      if (error) throw error;
      return data.flatMap((p) => (p.id ? [{ id: p.id, full_name: p.full_name ?? "", phone: p.phone }] : []));
    },
  });

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const supabase = createClient();
      const row = {
        farm_id: v.farm_id,
        // The database takes the farmer from the farm; this only satisfies the type.
        farmer_id: farmer?.id ?? schedule?.farmer_id ?? "",
        provider_id: v.provider_id || null,
        method: v.method,
        water_source: v.water_source || null,
        starts_on: v.starts_on,
        ends_on: v.ends_on || null,
        every_days: Number(v.every_days),
        duration_minutes: toNumber(v.duration_minutes),
        volume_litres: toNumber(v.volume_litres),
        status: v.status,
        notes: v.notes || null,
      };
      const saved = schedule?.id
        ? await supabase.from("irrigation_schedules").update(row).eq("id", schedule.id)
        : await supabase.from("irrigation_schedules").insert(row);
      if (saved.error) return void toast.error(saved.error.message);
      toast.success(t(editing ? "irrigation.updated" : "irrigation.created"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["irrigation-kpis"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? t("irrigation.editTitle") : t("irrigation.addTitle")}</DialogTitle>
          <DialogDescription>{t("irrigation.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="irrigation-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="i_farmer">{t("irrigation.fields.farmer")} *</FieldLabel>
                <FarmerPicker
                  id="i_farmer"
                  value={farmer}
                  disabled={editing}
                  onChange={(f) => {
                    setFarmer(f);
                    form.setValue("farm_id", "");
                  }}
                />
              </Field>
              <Field data-invalid={Boolean(errors.farm_id)}>
                <FieldLabel htmlFor="i_farm">{t("irrigation.fields.farm")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="farm_id"
                  render={({ field }) => (
                    <Select value={field.value} disabled={!farmer || editing} onValueChange={field.onChange}>
                      <SelectTrigger id="i_farm" className="w-full" aria-invalid={Boolean(errors.farm_id)}>
                        <SelectValue placeholder={farmer ? t("activities.chooseFarm") : t("activities.chooseFarmerFirst")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(farms.data ?? []).map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {`${f.farm_code}${f.name ? ` ${f.name}` : ""} - ${cropName(f.crop)}, ${formatArea(Number(f.size_ha) * 10000)}`}
                          </SelectItem>
                        ))}
                        {editing && schedule?.farm_id && !farms.data?.some((f) => f.id === schedule.farm_id) ? (
                          <SelectItem value={schedule.farm_id}>{schedule.farm_code}</SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FormFieldError error={errors.farm_id} />
              </Field>
              <Field data-invalid={Boolean(errors.method)}>
                <FieldLabel htmlFor="i_method">{t("irrigation.fields.method")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="method"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="i_method" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {IRRIGATION_METHODS.map((m) => (
                          <SelectItem key={m} value={m}>
                            {t(`irrigation.methods.${m}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="i_source">{t("irrigation.fields.source")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="water_source"
                  render={({ field }) => (
                    <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                      <SelectTrigger id="i_source" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("irrigation.notSet")}</SelectItem>
                        {WATER_SOURCES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {t(`irrigation.sources.${s}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(errors.every_days)}>
                <FieldLabel htmlFor="i_every">{t("irrigation.fields.everyDays")} *</FieldLabel>
                <Input id="i_every" inputMode="numeric" aria-invalid={Boolean(errors.every_days)} {...form.register("every_days")} />
                <FormFieldError error={errors.every_days} />
              </Field>
              <Field data-invalid={Boolean(errors.duration_minutes)}>
                <FieldLabel htmlFor="i_duration">{t("irrigation.fields.duration")}</FieldLabel>
                <Input id="i_duration" inputMode="numeric" aria-invalid={Boolean(errors.duration_minutes)} {...form.register("duration_minutes")} />
                <FormFieldError error={errors.duration_minutes} />
              </Field>
              <Field data-invalid={Boolean(errors.volume_litres)}>
                <FieldLabel htmlFor="i_volume">{t("irrigation.fields.volume")}</FieldLabel>
                <Input id="i_volume" inputMode="decimal" aria-invalid={Boolean(errors.volume_litres)} {...form.register("volume_litres")} />
                <FormFieldError error={errors.volume_litres} />
              </Field>
              <Field data-invalid={Boolean(errors.starts_on)}>
                <FieldLabel htmlFor="i_start">{t("irrigation.fields.startsOn")} *</FieldLabel>
                <Input id="i_start" type="date" aria-invalid={Boolean(errors.starts_on)} {...form.register("starts_on")} />
                <FormFieldError error={errors.starts_on} />
              </Field>
              <Field data-invalid={Boolean(errors.ends_on)}>
                <FieldLabel htmlFor="i_end">{t("irrigation.fields.endsOn")}</FieldLabel>
                <Input id="i_end" type="date" aria-invalid={Boolean(errors.ends_on)} {...form.register("ends_on")} />
                <FormFieldError error={errors.ends_on} />
              </Field>
              <Field>
                <FieldLabel htmlFor="i_status">{t("irrigation.fields.status")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="i_status" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {IRRIGATION_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {t(`irrigation.statuses.${s}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="i_provider">{t("irrigation.fields.provider")}</FieldLabel>
              <Controller
                control={form.control}
                name="provider_id"
                render={({ field }) => (
                  <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                    <SelectTrigger id="i_provider" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("irrigation.noProvider")}</SelectItem>
                      {(providers.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.phone ? `${p.full_name} (${p.phone})` : p.full_name}
                        </SelectItem>
                      ))}
                      {schedule?.provider_id && !providers.data?.some((p) => p.id === schedule.provider_id) ? (
                        <SelectItem value={schedule.provider_id}>{schedule.provider_name ?? ""}</SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>{t("irrigation.providerHint")}</FieldDescription>
            </Field>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="i_notes">{t("irrigation.fields.notes")}</FieldLabel>
              <Textarea id="i_notes" rows={2} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="irrigation-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
