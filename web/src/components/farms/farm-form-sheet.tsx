"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { Map as MapIcon, UserPlus } from "lucide-react";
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
import { LocationFields, type LocationValue } from "@/components/forms/location-fields";
import { FarmerFormDialog } from "@/components/farmers/farmer-form-dialog";
import { MappingDialog } from "@/components/map/mapping-dialog";
import { deepestArea, useAreaCentre } from "@/components/map/use-area-centre";
import { AreaValue } from "@/components/shared/area-value";
import { useSession } from "@/components/providers/session-provider";
import { useCrops } from "@/hooks/use-reference";
import { acresToHa, haToAcres, isPolygon, polygonAreaHa } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import { farmSchema, type FarmInput } from "@/lib/validation";
import type { FarmListRow } from "@/lib/datasets";

const LocatorMap = dynamic(() => import("@/components/map/locator-map").then((m) => m.LocatorMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export const OWNERSHIP = ["owned", "leased", "family", "communal", "other"] as const;

const empty: FarmInput = {
  farmer_id: "",
  name: "",
  crop: "",
  size_acres: "",
  region_id: null,
  district_id: null,
  ward_id: null,
  village_id: null,
  lat: null,
  lng: null,
  gps_accuracy_m: null,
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
  const [mappingOpen, setMappingOpen] = useState(false);
  const [newFarmerOpen, setNewFarmerOpen] = useState(false);
  const [picked, setPicked] = useState<FarmerOption | null>(null);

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
            size_acres: farm.size_ha !== null ? String(Number(haToAcres(Number(farm.size_ha)).toFixed(2))) : "",
            region_id: farm.region_id,
            district_id: farm.district_id,
            ward_id: farm.ward_id,
            village_id: farm.village_id,
            lat: farm.lat,
            lng: farm.lng,
            gps_accuracy_m: farm.gps_accuracy_m,
            boundary: isPolygon(farm.boundary) ? farm.boundary : null,
            ownership: (OWNERSHIP as readonly string[]).includes(farm.ownership ?? "") ? (farm.ownership as FarmInput["ownership"]) : "owned",
            ownership_notes: farm.ownership_notes ?? "",
          }
        : { ...empty, farmer_id: farmer?.id ?? "" },
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- forgets a farmer added in the last session
    setPicked(null);
  }, [open, farm, farmer, form]);

  const boundary = useWatch({ control: form.control, name: "boundary" });
  const lat = useWatch({ control: form.control, name: "lat" });
  const lng = useWatch({ control: form.control, name: "lng" });
  const farmerId = useWatch({ control: form.control, name: "farmer_id" });
  const accuracy = useWatch({ control: form.control, name: "gps_accuracy_m" });
  const location: LocationValue = {
    region_id: useWatch({ control: form.control, name: "region_id" }),
    district_id: useWatch({ control: form.control, name: "district_id" }),
    ward_id: useWatch({ control: form.control, name: "ward_id" }),
    village_id: useWatch({ control: form.control, name: "village_id" }),
  };
  const [areaLevel, areaId] = deepestArea(location);
  const centre = useAreaCentre(areaLevel, areaId);
  const focus = centre.data ?? null;
  const mappedHa = polygonAreaHa(boundary);
  const mappedAcres = haToAcres(mappedHa);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const supabase = createClient();
      const row = {
        farmer_id: v.farmer_id,
        name: v.name || null,
        crop: v.crop,
        size_ha: Number(acresToHa(Number(v.size_acres)).toFixed(4)),
        region_id: v.region_id,
        district_id: v.district_id,
        ward_id: v.ward_id,
        village_id: v.village_id,
        lat: v.lat,
        lng: v.lng,
        gps_accuracy_m: v.gps_accuracy_m,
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
                ) : (
                  <Field>
                    <FieldLabel>{t("farms.fields.farmer")}</FieldLabel>
                    <p className="text-sm">{`${own.data.full_name} (${own.data.farmer_code})`}</p>
                  </Field>
                )
              ) : (
                <Controller
                  control={form.control}
                  name="farmer_id"
                  render={({ field }) => (
                  <Field data-invalid={Boolean(errors.farmer_id)}>
                    <FieldLabel htmlFor="farm-farmer">{t("farms.fields.farmer")} *</FieldLabel>
                    <div className="flex gap-2">
                      <div className="min-w-0 flex-1">
                        <FarmerPicker
                          id="farm-farmer"
                          value={
                            field.value
                              ? picked?.id === field.value
                                ? picked
                                : initialFarmer?.id === field.value
                                  ? initialFarmer
                                  : { id: field.value, farmer_code: "", full_name: "", village_name: null }
                              : null
                          }
                          onChange={(f) => {
                            setPicked(f);
                            field.onChange(f?.id ?? "");
                          }}
                          invalid={Boolean(errors.farmer_id)}
                          disabled={editing || Boolean(farmer)}
                        />
                      </div>
                      {!editing && !farmer ? (
                        <Button type="button" variant="outline" onClick={() => setNewFarmerOpen(true)}>
                          <UserPlus aria-hidden />
                          {t("farms.newFarmer")}
                        </Button>
                      ) : null}
                    </div>
                    <FieldDescription>{t("farms.farmerSearchHint")}</FieldDescription>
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
                <Field data-invalid={Boolean(errors.size_acres)}>
                  <FieldLabel htmlFor="farm-size">{t("farms.fields.sizeAcres")} *</FieldLabel>
                  <Input id="farm-size" inputMode="decimal" aria-invalid={Boolean(errors.size_acres)} {...form.register("size_acres")} />
                  {errors.size_acres ? (
                    <FormFieldError error={errors.size_acres} />
                  ) : mappedHa > 0 ? (
                    <FieldDescription>
                      {t("farms.mappedAcres", { acres: format.number(mappedAcres, { maximumFractionDigits: 2 }) })}{" "}
                      <button
                        type="button"
                        className="font-medium text-brand-accent hover:underline"
                        onClick={() => form.setValue("size_acres", mappedAcres.toFixed(2), { shouldDirty: true, shouldValidate: true })}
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
                <p className="text-xs text-muted-foreground">{t("farms.locationFlowHint")}</p>
              </div>
              <LocationFields
                value={location}
                required={{ region: false, district: false }}
                onChange={(next) => {
                  (Object.keys(next) as (keyof LocationValue)[]).forEach((k) => form.setValue(k, next[k], { shouldDirty: true }));
                  // After the ward, go straight on to mapping the farm.
                  if (next.ward_id && next.ward_id !== location.ward_id && !boundary && lat === null) setMappingOpen(true);
                }}
              />
              <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
                <div className="h-64">{open ? <LocatorMap boundary={boundary} lat={lat} lng={lng} focus={focus} /> : null}</div>
                <div className="flex flex-col gap-3 text-sm">
                  <Button type="button" onClick={() => setMappingOpen(true)}>
                    <MapIcon aria-hidden />
                    {boundary || lat !== null ? t("farms.editMapping") : t("farms.mapFarm")}
                  </Button>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{t("farms.centrePoint")}</dt>
                      <dd className="text-right tabular-nums">{lat !== null && lng !== null ? `${lat}, ${lng}` : t("farms.notYet")}</dd>
                    </div>
                    {accuracy !== null ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">{t("farms.gpsAccuracy")}</dt>
                        <dd className="tabular-nums">{t("farms.metres", { m: accuracy })}</dd>
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{t("farms.boundary")}</dt>
                      <dd>{boundary ? <AreaValue m2={mappedHa * 10000} /> : t("farms.notYet")}</dd>
                    </div>
                  </dl>
                  {errors.lat ? <FormFieldError error={errors.lat} /> : null}
                </div>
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
        <MappingDialog
          open={mappingOpen}
          onOpenChange={setMappingOpen}
          value={{ boundary, lat, lng, accuracy }}
          focus={focus ? [focus.lng, focus.lat] : null}
          focusZoom={focus?.zoom ?? 12}
          farmerId={farmerId || null}
          onDone={(next) => {
            form.setValue("boundary", next.boundary, { shouldDirty: true });
            form.setValue("lat", next.lat, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
            form.setValue("lng", next.lng, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
            form.setValue("gps_accuracy_m", next.accuracy ?? null, { shouldDirty: true });
          }}
        />
        <FarmerFormDialog
          open={newFarmerOpen}
          onOpenChange={setNewFarmerOpen}
          farmer={null}
          onSaved={async (id) => {
            const { data } = await createClient().from("farmers_list").select("id, farmer_code, full_name, village_name").eq("id", id).maybeSingle();
            if (!data) return;
            setPicked({ id, farmer_code: data.farmer_code ?? "", full_name: data.full_name ?? "", village_name: data.village_name });
            form.setValue("farmer_id", id, { shouldDirty: true, shouldValidate: true });
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
