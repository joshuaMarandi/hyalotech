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
import { createClient } from "@/lib/supabase/client";
import { sampleSchema, toNumber, type SampleInput } from "@/lib/validation";

const today = () => new Date().toISOString().slice(0, 10);
const empty = (): SampleInput => ({ farm_id: "", sampled_on: today(), depth_cm: "20", lat: "", lng: "", notes: "" });

/** Records a soil sample taken on a farm. The lab workflow starts at Collected. */
export function SampleFormDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (id: string) => void;
}) {
  const t = useTranslations();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const form = useForm<SampleInput>({ resolver: zodResolver(sampleSchema), defaultValues: empty() });
  const { errors } = form.formState;

  const farms = useQuery({
    queryKey: ["farmer-farms", farmer?.id],
    enabled: Boolean(farmer),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farm_plots")
        .select("id, farm_code, name, crop, size_ha, lat, lng")
        .eq("farmer_id", farmer!.id)
        .is("deleted_at", null)
        .order("farm_code");
      if (error) throw error;
      return data;
    },
  });

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFarmer(null);
  }

  useEffect(() => {
    if (open) form.reset(empty());
  }, [open, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const { data, error } = await createClient()
        .from("soil_samples")
        .insert({
          farm_id: v.farm_id,
          sampled_on: v.sampled_on,
          depth_cm: Number(v.depth_cm),
          lat: toNumber(v.lat),
          lng: toNumber(v.lng),
          notes: v.notes || null,
        })
        .select("id, sample_code")
        .single();
      if (error) return void toast.error(error.message);
      toast.success(t("soil.created", { code: data.sample_code }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
      onCreated?.(data.id);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("soil.addTitle")}</DialogTitle>
          <DialogDescription>{t("soil.addDescription")}</DialogDescription>
        </DialogHeader>
        <form id="sample-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="s_farmer">{t("soil.fields.farmer")} *</FieldLabel>
              <FarmerPicker
                id="s_farmer"
                value={farmer}
                onChange={(f) => {
                  setFarmer(f);
                  form.setValue("farm_id", "");
                }}
              />
            </Field>
            <Field data-invalid={Boolean(errors.farm_id)}>
              <FieldLabel htmlFor="s_farm">{t("soil.fields.farm")} *</FieldLabel>
              <Controller
                control={form.control}
                name="farm_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    disabled={!farmer}
                    onValueChange={(id) => {
                      field.onChange(id);
                      const farm = farms.data?.find((f) => f.id === id);
                      if (farm?.lat !== null && farm?.lat !== undefined && !form.getValues("lat")) {
                        form.setValue("lat", String(farm.lat));
                        form.setValue("lng", String(farm.lng ?? ""));
                      }
                    }}
                  >
                    <SelectTrigger id="s_farm" className="w-full" aria-invalid={Boolean(errors.farm_id)}>
                      <SelectValue placeholder={farmer ? t("soil.selectFarm") : t("soil.selectFarmerFirst")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(farms.data ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.farm_code} - {f.name || cropName(f.crop)} ({f.size_ha} ha)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {farmer && farms.data?.length === 0 ? <FieldDescription>{t("soil.noFarms")}</FieldDescription> : null}
              <FormFieldError error={errors.farm_id} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.sampled_on)}>
                <FieldLabel htmlFor="s_date">{t("soil.fields.sampledOn")} *</FieldLabel>
                <Input id="s_date" type="date" max={today()} aria-invalid={Boolean(errors.sampled_on)} {...form.register("sampled_on")} />
                <FormFieldError error={errors.sampled_on} />
              </Field>
              <Field data-invalid={Boolean(errors.depth_cm)}>
                <FieldLabel htmlFor="s_depth">{t("soil.fields.depthCm")} *</FieldLabel>
                <Input id="s_depth" inputMode="numeric" aria-invalid={Boolean(errors.depth_cm)} {...form.register("depth_cm")} />
                <FormFieldError error={errors.depth_cm} />
              </Field>
              <Field data-invalid={Boolean(errors.lat)}>
                <FieldLabel htmlFor="s_lat">{t("farms.fields.lat")}</FieldLabel>
                <Input id="s_lat" inputMode="decimal" aria-invalid={Boolean(errors.lat)} {...form.register("lat")} />
                <FormFieldError error={errors.lat} />
              </Field>
              <Field data-invalid={Boolean(errors.lng)}>
                <FieldLabel htmlFor="s_lng">{t("farms.fields.lng")}</FieldLabel>
                <Input id="s_lng" inputMode="decimal" aria-invalid={Boolean(errors.lng)} {...form.register("lng")} />
                <FormFieldError error={errors.lng} />
              </Field>
            </div>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="s_notes">{t("soil.fields.notes")}</FieldLabel>
              <Textarea id="s_notes" rows={2} placeholder={t("soil.notesPlaceholder")} aria-invalid={Boolean(errors.notes)} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="sample-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("soil.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
