"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Camera, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { CropMultiSelect } from "@/components/forms/crop-multi-select";
import { LocationFields } from "@/components/forms/location-fields";
import { createClient } from "@/lib/supabase/client";
import { compressImage, IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/image";
import { farmerSchema, type FarmerInput } from "@/lib/validation";
import type { FarmerListRow } from "@/lib/datasets";

const empty: FarmerInput = {
  full_name: "",
  phone: "",
  gender: null,
  birth_year: "",
  region_id: null,
  district_id: null,
  ward_id: null,
  village_id: null,
  crops: [],
  language: "sw",
  status: "active",
};

function toInput(f: FarmerListRow): FarmerInput {
  return {
    full_name: f.full_name ?? "",
    phone: f.phone ?? "",
    gender: f.gender === "female" || f.gender === "male" ? f.gender : null,
    birth_year: f.birth_year ? String(f.birth_year) : "",
    region_id: f.region_id,
    district_id: f.district_id,
    ward_id: f.ward_id,
    village_id: f.village_id,
    crops: f.crops ?? [],
    language: f.language === "en" ? "en" : "sw",
    status: f.status === "inactive" ? "inactive" : "active",
  };
}

/** Create or edit a farmer. The Farmer ID is assigned by the database. */
export function FarmerFormDialog({
  open,
  onOpenChange,
  farmer,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  farmer: FarmerListRow | null;
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const editing = Boolean(farmer?.id);

  const form = useForm<FarmerInput>({ resolver: zodResolver(farmerSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) {
      form.reset(farmer ? toInput(farmer) : empty);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the picked photo each time the dialog opens
      setPhoto(null);
    }
  }, [open, farmer, form]);

  useEffect(() => {
    if (!photo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the preview URL must be created and revoked with the file
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error(t("profile.photoWrongType"));
    if (file.size > MAX_IMAGE_BYTES) return void toast.error(t("farmers.photoTooLarge"));
    setPhoto(file);
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const supabase = createClient();
      const row = {
        full_name: v.full_name.trim().replace(/\s+/g, " "),
        phone: v.phone || null,
        gender: v.gender,
        birth_year: v.birth_year ? Number(v.birth_year) : null,
        region_id: v.region_id,
        district_id: v.district_id,
        ward_id: v.ward_id,
        village_id: v.village_id,
        crops: v.crops,
        language: v.language,
        status: v.status,
      };

      const saved = editing
        ? await supabase.from("farmers").update(row).eq("id", farmer!.id!).select("id, farmer_code").single()
        : await supabase.from("farmers").insert(row).select("id, farmer_code").single();
      if (saved.error || !saved.data) {
        toast.error(saved.error?.message ?? t("common.somethingWrong"));
        return;
      }

      if (photo) {
        try {
          const blob = await compressImage(photo);
          const path = `${saved.data.id}/photo-${Date.now()}.jpg`;
          const up = await supabase.storage.from("farmer-photos").upload(path, blob, { contentType: "image/jpeg" });
          if (up.error) throw up.error;
          const old = farmer?.photo_path;
          await supabase.from("farmers").update({ photo_path: path }).eq("id", saved.data.id);
          if (old) await supabase.storage.from("farmer-photos").remove([old]);
        } catch {
          toast.warning(t("farmers.photoFailed"));
        }
      }

      toast.success(editing ? t("farmers.updated") : t("farmers.created", { code: saved.data.farmer_code }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["farmer", saved.data.id] });
      onOpenChange(false);
      onSaved?.(saved.data.id);
    }),
  );

  const location = {
    region_id: useWatch({ control: form.control, name: "region_id" }),
    district_id: useWatch({ control: form.control, name: "district_id" }),
    ward_id: useWatch({ control: form.control, name: "ward_id" }),
    village_id: useWatch({ control: form.control, name: "village_id" }),
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b p-6 pb-4 pr-12">
          <DialogTitle>{editing ? t("farmers.editTitle", { code: farmer?.farmer_code ?? "" }) : t("farmers.addTitle")}</DialogTitle>
          <DialogDescription>{t("common.requiredHint")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <FieldGroup className="p-6">
              <div className="flex items-center gap-4">
                <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                    <img src={preview} alt="" className="size-full object-cover" />
                  ) : (
                    <Camera className="size-6 text-muted-foreground" aria-hidden />
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                      <Camera aria-hidden />
                      {editing && farmer?.photo_path ? t("farmers.replacePhoto") : t("farmers.addPhoto")}
                    </Button>
                    {photo ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                        <X aria-hidden />
                        {t("common.cancel")}
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{t("farmers.photoHint")}</p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={IMAGE_TYPES.join(",")}
                    capture="environment"
                    className="sr-only"
                    aria-label={t("farmers.addPhoto")}
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.full_name)} className="sm:col-span-2">
                  <FieldLabel htmlFor="full_name">{t("farmers.fields.fullName")} *</FieldLabel>
                  <Input id="full_name" autoComplete="off" aria-invalid={Boolean(errors.full_name)} {...form.register("full_name")} />
                  <FormFieldError error={errors.full_name} />
                </Field>
                <Field data-invalid={Boolean(errors.phone)}>
                  <FieldLabel htmlFor="phone">{t("farmers.fields.phone")}</FieldLabel>
                  <Input id="phone" type="tel" placeholder="+255" aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
                  {errors.phone ? <FormFieldError error={errors.phone} /> : <FieldDescription>{t("profile.phoneHint")}</FieldDescription>}
                </Field>
                <Field data-invalid={Boolean(errors.birth_year)}>
                  <FieldLabel htmlFor="birth_year">{t("farmers.fields.birthYear")}</FieldLabel>
                  <Input id="birth_year" inputMode="numeric" maxLength={4} aria-invalid={Boolean(errors.birth_year)} {...form.register("birth_year")} />
                  <FormFieldError error={errors.birth_year} />
                </Field>
                <Controller
                  control={form.control}
                  name="gender"
                  render={({ field }) => (
                    <Field>
                      <FieldLabel>{t("farmers.fields.gender")}</FieldLabel>
                      <RadioGroup value={field.value ?? ""} onValueChange={(v) => field.onChange(v || null)} className="flex gap-6">
                        {(["female", "male"] as const).map((g) => (
                          <label key={g} className="flex items-center gap-2 text-sm">
                            <RadioGroupItem value={g} />
                            {t(`farmers.gender.${g}`)}
                          </label>
                        ))}
                      </RadioGroup>
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="language"
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor="language">{t("farmers.fields.language")}</FieldLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="language" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sw">{t("language.sw")}</SelectItem>
                          <SelectItem value="en">{t("language.en")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
              </div>

              <FieldSeparator />
              <LocationFields
                value={location}
                onChange={(next) => {
                  (Object.keys(next) as (keyof typeof next)[]).forEach((k) =>
                    form.setValue(k, next[k], { shouldDirty: true, shouldValidate: form.formState.isSubmitted }),
                  );
                }}
                errors={{ region_id: errors.region_id, district_id: errors.district_id }}
              />

              <FieldSeparator />
              <Controller
                control={form.control}
                name="crops"
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="crops">{t("farmers.fields.crops")}</FieldLabel>
                    <CropMultiSelect id="crops" value={field.value} onChange={field.onChange} />
                  </Field>
                )}
              />
              {editing ? (
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <Field className="max-w-xs">
                      <FieldLabel htmlFor="status">{t("farmers.fields.status")}</FieldLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="status" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="active">{t("farmers.status.active")}</SelectItem>
                          <SelectItem value="inactive">{t("farmers.status.inactive")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
              ) : null}
            </FieldGroup>
          </div>
          <DialogFooter className="m-0 shrink-0 border-t bg-popover p-4">
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              {editing ? t("common.save") : t("farmers.addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
