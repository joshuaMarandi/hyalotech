"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useFormatter, useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useSession } from "@/components/providers/session-provider";
import { useCrops } from "@/hooks/use-reference";
import { isPolygon, polygonAreaHa } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import { farmSchema, type FarmInput } from "@/lib/validation";
import type { FarmListRow } from "@/lib/datasets";

const BoundaryEditor = dynamic(() => import("@/components/map/boundary-editor").then((m) => m.BoundaryEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
});

export const OWNERSHIP = ["owned", "leased", "family", "communal", "other"] as const;

const empty: FarmInput = {
  farmer_id: "",
  name: "",
  crop: "",
  size_ha: "",
  lat: null,
  lng: null,
  boundary: null,
  ownership: "owned",
  ownership_notes: "",
};

/** Create or edit a farm, including boundary drawing. The Farm ID comes from the database. */
export function FarmFormSheet({
  open,
  onOpenChange,
  farm,
  farmer: farmerProp,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Farm being edited, or null to create */
  farm: FarmListRow | null;
  /** Preselected farmer when creating from a farmer's page */
  farmer?: FarmerOption | null;
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const crops = useCrops();
  const [pending, startTransition] = useTransition();
  const editing = Boolean(farm?.id);
  const { role, userId } = useSession();
  // A farmer adds farms to their own record, so they are not asked to pick a farmer.
  const isFarmer = role === "farmer";
  const own = useQuery({
    queryKey: ["own-farmer", userId],
    enabled: isFarmer && open,
    queryFn: async () => {
      const { data, error } = await createClient().from("farmers_list").select("id, farmer_code, full_name, village_name").eq("profile_id", userId).maybeSingle();
      if (error) throw error;
      return data ? ({ id: data.id!, farmer_code: data.farmer_code ?? "", full_name: data.full_name ?? "", village_name: data.village_name } as FarmerOption) : null;
    },
  });
  const farmer = farmerProp ?? (isFarmer ? (own.data ?? null) : null);
  // Remount the map editor after each reset so it starts from the right boundary.
  const [editorKey, setEditorKey] = useState(0);

  const form = useForm<FarmInput>({ resolver: zodResolver(farmSchema), defaultValues: empty });
  const { errors } = form.formState;

  const initialFarmer = useMemo<FarmerOption | null>(() => {
    if (farm?.farmer_id) return { id: farm.farmer_id, farmer_code: farm.farmer_code ?? "", full_name: farm.farmer_name ?? "", village_name: farm.village_name };
    return farmer ?? null;
  }, [farm, farmer]);

  useEffect(() => {
    if (!open) return;
    form.reset(
      farm
        ? {
            farmer_id: farm.farmer_id ?? "",
            name: farm.name ?? "",
            crop: farm.crop ?? "",
            size_ha: farm.size_ha !== null ? String(farm.size_ha) : "",
            lat: farm.lat,
            lng: farm.lng,
            boundary: isPolygon(farm.boundary) ? farm.boundary : null,
            ownership: (OWNERSHIP as readonly string[]).includes(farm.ownership ?? "") ? (farm.ownership as FarmInput["ownership"]) : "owned",
            ownership_notes: farm.ownership_notes ?? "",
          }
        : { ...empty, farmer_id: farmer?.id ?? "" },
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- remounts the map editor each time the sheet opens
    setEditorKey((k) => k + 1);
  }, [open, farm, farmer, form]);

  const boundary = useWatch({ control: form.control, name: "boundary" });
  const lat = useWatch({ control: form.control, name: "lat" });
  const lng = useWatch({ control: form.control, name: "lng" });
  const farmerId = useWatch({ control: form.control, name: "farmer_id" });
  const mappedHa = polygonAreaHa(boundary);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const supabase = createClient();
      const row = {
        farmer_id: v.farmer_id,
        name: v.name || null,
        crop: v.crop,
        size_ha: Number(v.size_ha),
        lat: v.lat,
        lng: v.lng,
        boundary: v.boundary,
        ownership: v.ownership,
        ownership_notes: v.ownership_notes || null,
      };
      const saved = editing
        ? await supabase.from("farm_plots").update(row).eq("id", farm!.id!).select("id, farm_code").single()
        : await supabase.from("farm_plots").insert(row).select("id, farm_code").single();
      if (saved.error || !saved.data) {
        toast.error(saved.error?.message ?? t("common.somethingWrong"));
        return;
      }
      toast.success(editing ? t("farms.updated") : t("farms.created", { code: saved.data.farm_code }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["list"] }),
        queryClient.invalidateQueries({ queryKey: ["farm", saved.data.id] }),
        queryClient.invalidateQueries({ queryKey: ["farmer-farms"] }),
        queryClient.invalidateQueries({ queryKey: ["farmer"] }),
        queryClient.invalidateQueries({ queryKey: ["farm-map"] }),
      ]);
      onOpenChange(false);
      onSaved?.(saved.data.id);
    }),
  );

  const numberField = (name: "lat" | "lng", label: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Field data-invalid={Boolean(errors[name])}>
          <FieldLabel htmlFor={`farm-${name}`}>{label}</FieldLabel>
          <Input
            id={`farm-${name}`}
            inputMode="decimal"
            value={field.value ?? ""}
            aria-invalid={Boolean(errors[name])}
            onChange={(e) => {
              const raw = e.target.value.trim();
              const n = Number(raw);
              field.onChange(raw === "" || !Number.isFinite(n) ? null : n);
            }}
          />
          <FormFieldError error={errors[name]} />
        </Field>
      )}
    />
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,64rem)]">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{editing ? t("farms.editTitle", { code: farm?.farm_code ?? "" }) : t("farms.addTitle")}</SheetTitle>
          <SheetDescription>{t("common.requiredHint")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <ScrollArea className="min-h-0 flex-1">
            <FieldGroup className="p-6">
              {isFarmer && !farmerProp && !editing ? (
                own.isPending ? (
                  <Skeleton className="h-9 w-full" />
                ) : !own.data ? (
                  <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{t("farms.noOwnFarmer")}</p>
                ) : null
              ) : (
                <Controller
                  control={form.control}
                  name="farmer_id"
                  render={({ field }) => (
                  <Field data-invalid={Boolean(errors.farmer_id)}>
                    <FieldLabel htmlFor="farm-farmer">{t("farms.fields.farmer")} *</FieldLabel>
                    <FarmerPicker
                      id="farm-farmer"
                      value={field.value ? (initialFarmer?.id === field.value ? initialFarmer : { id: field.value, farmer_code: "", full_name: "", village_name: null }) : null}
                      onChange={(f) => field.onChange(f?.id ?? "")}
                      invalid={Boolean(errors.farmer_id)}
                      disabled={editing || Boolean(farmer)}
                    />
                    <FormFieldError error={errors.farmer_id} />
                  </Field>
                )}
                />
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="farm-name">{t("farms.fields.name")}</FieldLabel>
                  <Input id="farm-name" placeholder={t("farms.namePlaceholder")} {...form.register("name")} />
                  <FormFieldError error={errors.name} />
                </Field>
                <Controller
                  control={form.control}
                  name="crop"
                  render={({ field }) => (
                    <Field data-invalid={Boolean(errors.crop)}>
                      <FieldLabel htmlFor="farm-crop">{t("farms.fields.crop")} *</FieldLabel>
                      <Select value={field.value || undefined} onValueChange={field.onChange}>
                        <SelectTrigger id="farm-crop" className="w-full" aria-invalid={Boolean(errors.crop)}>
                          <SelectValue placeholder={t("farms.selectCrop")} />
                        </SelectTrigger>
                        <SelectContent>
                          {(crops.data ?? []).map((c) => (
                            <SelectItem key={c.code} value={c.code}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormFieldError error={errors.crop} />
                    </Field>
                  )}
                />
                <Field data-invalid={Boolean(errors.size_ha)}>
                  <FieldLabel htmlFor="farm-size">{t("farms.fields.sizeHa")} *</FieldLabel>
                  <Input id="farm-size" inputMode="decimal" aria-invalid={Boolean(errors.size_ha)} {...form.register("size_ha")} />
                  {errors.size_ha ? (
                    <FormFieldError error={errors.size_ha} />
                  ) : mappedHa > 0 ? (
                    <FieldDescription>
                      {t("farms.mappedArea", { ha: format.number(mappedHa, { maximumFractionDigits: 2 }) })}{" "}
                      <button
                        type="button"
                        className="font-medium text-brand-accent hover:underline"
                        onClick={() => form.setValue("size_ha", mappedHa.toFixed(2), { shouldDirty: true, shouldValidate: true })}
                      >
                        {t("farms.useMappedArea")}
                      </button>
                    </FieldDescription>
                  ) : null}
                </Field>
                <Controller
                  control={form.control}
                  name="ownership"
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor="farm-ownership">{t("farms.fields.ownership")}</FieldLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="farm-ownership" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {OWNERSHIP.map((o) => (
                            <SelectItem key={o} value={o}>
                              {t(`farms.ownership.${o}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
                <Field data-invalid={Boolean(errors.ownership_notes)} className="sm:col-span-2">
                  <FieldLabel htmlFor="farm-notes">{t("farms.fields.ownershipNotes")}</FieldLabel>
                  <Textarea id="farm-notes" rows={2} {...form.register("ownership_notes")} />
                  <FormFieldError error={errors.ownership_notes} />
                </Field>
              </div>

              <FieldSeparator />
              <div className="space-y-1">
                <p className="text-sm font-medium">{t("farms.mapSection")}</p>
                <p className="text-xs text-muted-foreground">{t("farms.mapSectionHint")}</p>
              </div>
              {open ? (
                <BoundaryEditor
                  key={editorKey}
                  value={{ boundary, lat, lng }}
                  focus={null}
                  farmerId={farmerId || null}
                  onChange={(next) => {
                    form.setValue("boundary", next.boundary, { shouldDirty: true });
                    form.setValue("lat", next.lat, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
                    form.setValue("lng", next.lng, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
                  }}
                />
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                {numberField("lat", t("farms.fields.lat"))}
                {numberField("lng", t("farms.fields.lng"))}
              </div>
            </FieldGroup>
          </ScrollArea>
          <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              {editing ? t("common.save") : t("farms.addSubmit")}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
