"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Camera, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import type { ActivityListRow } from "@/lib/datasets";
import { compressImage, IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import {
  ACTIVITY_TYPES,
  ACTIVITY_UNITS,
  activitySchema,
  INPUT_ACTIVITIES,
  PLAN_ACTIVITIES,
  toNumber,
  type ActivityInput,
  type ActivityType,
} from "@/lib/validation";
import { useFarmPlots } from "@/components/finance/expense-data";
import { ActivityPhotos } from "./activity-photos";
import { useFormatArea } from "@/components/shared/area-value";

const NONE = "none";
const MAX_NEW_PHOTOS = 5;
const today = () => new Date().toISOString().slice(0, 10);
const empty = (): ActivityInput => ({
  farm_id: "",
  activity_type: "weeding",
  done_on: today(),
  recommendation_id: "",
  calendar_entry_id: "",
  product: "",
  quantity: "",
  unit: "",
  plot_id: "",
  area_ha: "",
  labour_workers: "",
  labour_days: "",
  notes: "",
});
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));

/**
 * Logs or edits a farm activity. Fertilizer and foliar applications can be
 * linked to a task of the farm's approved plan; saving ticks that task done.
 */
export function ActivityFormDialog({
  open,
  activity,
  onOpenChange,
}: {
  open: boolean;
  activity: ActivityListRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const formatArea = useFormatArea();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const form = useForm<ActivityInput>({ resolver: zodResolver(activitySchema), defaultValues: empty() });
  const { errors } = form.formState;
  const editing = Boolean(activity);
  const [type, farmId, recId, plotId] = useWatch({ control: form.control, name: ["activity_type", "farm_id", "recommendation_id", "plot_id"] });
  const plots = useFarmPlots(farmId);
  const usesInput = INPUT_ACTIVITIES.includes(type as ActivityType);
  const usesPlan = PLAN_ACTIVITIES.includes(type as ActivityType);

  // Reset local state while rendering when the dialog opens (React's
  // "adjust state on prop change" pattern), and the form in an effect.
  const [openedFor, setOpenedFor] = useState<{ open: boolean; activity: ActivityListRow | null }>({ open: false, activity: null });
  if (open && (!openedFor.open || openedFor.activity !== activity)) {
    setOpenedFor({ open, activity });
    setPhotos([]);
    setFarmer(
      activity
        ? { id: activity.farmer_id ?? "", farmer_code: activity.farmer_code ?? "", full_name: activity.farmer_name ?? "", village_name: null }
        : null,
    );
  } else if (!open && openedFor.open) {
    setOpenedFor({ open: false, activity: null });
  }

  useEffect(() => {
    if (!open) return;
    if (activity) {
      form.reset({
        farm_id: activity.farm_id ?? "",
        activity_type: (activity.activity_type as ActivityType) ?? "other",
        done_on: activity.done_on ?? today(),
        recommendation_id: activity.recommendation_id ?? "",
        calendar_entry_id: activity.calendar_entry_id ?? "",
        product: activity.product ?? "",
        quantity: str(activity.quantity),
        unit: activity.unit ?? "",
        plot_id: activity.plot_is_whole_farm ? "" : (activity.plot_id ?? ""),
        area_ha: str(activity.area_ha),
        labour_workers: str(activity.labour_workers),
        labour_days: str(activity.labour_days),
        notes: activity.notes ?? "",
      });
    } else {
      form.reset(empty());
    }
  }, [open, activity, form]);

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

  // Plot size comes from the chosen plot; the whole farm uses its mapped or recorded size.
  const chosenPlot = (plots.data ?? []).find((p) => (plotId ? p.id === plotId : p.is_whole_farm));
  const farmSize = (farms.data ?? []).find((f) => f.id === farmId)?.size_ha;
  const plotSize = chosenPlot?.area_ha ?? (chosenPlot?.is_whole_farm || !chosenPlot ? farmSize : null);

  // Approved plans of the farm. Roles that cannot see plans get an empty list.
  const plans = useQuery({
    queryKey: ["farm-plans", farmId],
    enabled: Boolean(farmId) && usesPlan,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("recommendations")
        .select("id, rec_code, crop, planting_date, application_calendar(id, due_on, activity, done_at)")
        .eq("farm_id", farmId)
        .eq("status", "approved")
        .is("deleted_at", null)
        .order("planting_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const tasks = (plans.data?.find((p) => p.id === recId)?.application_calendar ?? [])
    .filter((c) => !c.done_at || c.id === activity?.calendar_entry_id)
    .sort((a, b) => a.due_on.localeCompare(b.due_on));

  const addPhotos = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    const bad = files.find((f) => !IMAGE_TYPES.includes(f.type) || f.size > MAX_IMAGE_BYTES);
    if (bad) toast.error(t("farmers.photoTooLarge"));
    setPhotos((p) => [...p, ...files.filter((f) => f !== bad && IMAGE_TYPES.includes(f.type) && f.size <= MAX_IMAGE_BYTES)].slice(0, MAX_NEW_PHOTOS));
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const supabase = createClient();
      const plan = PLAN_ACTIVITIES.includes(v.activity_type);
      const input = INPUT_ACTIVITIES.includes(v.activity_type);
      const row = {
        farm_id: v.farm_id,
        // The database takes the farmer from the farm; this only satisfies the type.
        farmer_id: farmer?.id ?? activity?.farmer_id ?? "",
        activity_type: v.activity_type,
        done_on: v.done_on,
        recommendation_id: plan && v.recommendation_id ? v.recommendation_id : null,
        calendar_entry_id: plan && v.recommendation_id && v.calendar_entry_id ? v.calendar_entry_id : null,
        product: input ? v.product || null : null,
        quantity: input ? toNumber(v.quantity) : null,
        unit: input && v.quantity ? v.unit || null : null,
        // Empty means the whole-farm plot; the database fills it in.
        plot_id: v.plot_id || null,
        area_ha: toNumber(v.area_ha),
        labour_workers: v.labour_workers === "" ? null : Number(v.labour_workers),
        labour_days: toNumber(v.labour_days),
        notes: v.notes || null,
      };
      const saved = activity?.id
        ? await supabase.from("farm_activities").update(row).eq("id", activity.id).select("id").single()
        : await supabase.from("farm_activities").insert(row).select("id").single();
      if (saved.error) return void toast.error(saved.error.message);

      for (const file of photos) {
        const blob = await compressImage(file);
        const path = `${saved.data.id}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("activity-photos").upload(path, blob, { contentType: "image/jpeg" });
        const ins = up.error ? up : await supabase.from("farm_activity_photos").insert({ activity_id: saved.data.id, storage_path: path });
        if (ins.error) {
          await supabase.storage.from("activity-photos").remove([path]);
          toast.error(t("activities.photoFailed"));
          break;
        }
      }

      toast.success(t(editing ? "activities.updated" : "activities.created"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["activity-photos"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? t("activities.editTitle") : t("activities.addTitle")}</DialogTitle>
          <DialogDescription>{t("activities.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="activity-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="a_farmer">{t("activities.fields.farmer")} *</FieldLabel>
                <FarmerPicker
                  id="a_farmer"
                  value={farmer}
                  disabled={editing}
                  onChange={(f) => {
                    setFarmer(f);
                    form.setValue("farm_id", "");
                    form.setValue("plot_id", "");
                    form.setValue("recommendation_id", "");
                    form.setValue("calendar_entry_id", "");
                  }}
                />
              </Field>
              <Field data-invalid={Boolean(errors.farm_id)}>
                <FieldLabel htmlFor="a_farm">{t("activities.fields.farm")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="farm_id"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      disabled={!farmer || editing}
                      onValueChange={(id) => {
                        field.onChange(id);
                        form.setValue("plot_id", "");
                        form.setValue("recommendation_id", "");
                        form.setValue("calendar_entry_id", "");
                      }}
                    >
                      <SelectTrigger id="a_farm" className="w-full" aria-invalid={Boolean(errors.farm_id)}>
                        <SelectValue placeholder={farmer ? t("activities.chooseFarm") : t("activities.chooseFarmerFirst")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(farms.data ?? []).map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {`${f.farm_code}${f.name ? ` ${f.name}` : ""} - ${cropName(f.crop)}, ${formatArea(Number(f.size_ha) * 10000)}`}
                          </SelectItem>
                        ))}
                        {editing && activity?.farm_id && !farms.data?.some((f) => f.id === activity.farm_id) ? (
                          <SelectItem value={activity.farm_id}>{activity.farm_code}</SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FormFieldError error={errors.farm_id} />
              </Field>
              <Field data-invalid={Boolean(errors.activity_type)}>
                <FieldLabel htmlFor="a_type">{t("activities.fields.type")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="activity_type"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="a_type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACTIVITY_TYPES.map((a) => (
                          <SelectItem key={a} value={a}>
                            {t(`activities.types.${a}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field data-invalid={Boolean(errors.done_on)}>
                <FieldLabel htmlFor="a_date">{t("activities.fields.doneOn")} *</FieldLabel>
                <Input id="a_date" type="date" max={today()} aria-invalid={Boolean(errors.done_on)} {...form.register("done_on")} />
                <FormFieldError error={errors.done_on} />
              </Field>
            </div>

            {usesPlan ? (
              <div className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="a_plan">{t("activities.fields.plan")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="recommendation_id"
                    render={({ field }) => (
                      <Select
                        value={field.value || NONE}
                        disabled={!farmId}
                        onValueChange={(v) => {
                          field.onChange(v === NONE ? "" : v);
                          form.setValue("calendar_entry_id", "");
                        }}
                      >
                        <SelectTrigger id="a_plan" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t("activities.noPlan")}</SelectItem>
                          {(plans.data ?? []).map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {`${p.rec_code} - ${cropName(p.crop)}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FieldDescription>{farmId && plans.data?.length === 0 ? t("activities.noApprovedPlan") : t("activities.planHint")}</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="a_task">{t("activities.fields.task")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="calendar_entry_id"
                    render={({ field }) => (
                      <Select value={field.value || NONE} disabled={!recId} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                        <SelectTrigger id="a_task" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t("activities.noTask")}</SelectItem>
                          {tasks.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {`${format.dateTime(new Date(`${c.due_on}T00:00:00`), { dateStyle: "medium" })} - ${c.activity}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FieldDescription>{t("activities.taskHint")}</FieldDescription>
                </Field>
              </div>
            ) : null}

            {usesInput ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field data-invalid={Boolean(errors.product)} className="sm:col-span-3">
                  <FieldLabel htmlFor="a_product">{t("activities.fields.product")}</FieldLabel>
                  <Input id="a_product" placeholder={t(`activities.productPlaceholder.${type === "planting" ? "seed" : "input"}`)} {...form.register("product")} />
                  <FormFieldError error={errors.product} />
                </Field>
                <Field data-invalid={Boolean(errors.quantity)} className="sm:col-span-2">
                  <FieldLabel htmlFor="a_qty">{t("activities.fields.quantity")}</FieldLabel>
                  <Input id="a_qty" inputMode="decimal" aria-invalid={Boolean(errors.quantity)} {...form.register("quantity")} />
                  <FormFieldError error={errors.quantity} />
                </Field>
                <Field data-invalid={Boolean(errors.unit)}>
                  <FieldLabel htmlFor="a_unit">{t("activities.fields.unit")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="unit"
                    render={({ field }) => (
                      <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                        <SelectTrigger id="a_unit" className="w-full" aria-invalid={Boolean(errors.unit)}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t("activities.noUnit")}</SelectItem>
                          {ACTIVITY_UNITS.map((u) => (
                            <SelectItem key={u} value={u}>
                              {t(`activities.units.${u}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FormFieldError error={errors.unit} />
                </Field>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="a_plot">{t("activities.fields.plot")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="plot_id"
                  render={({ field }) => (
                    <Select value={field.value || NONE} disabled={!farmId} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                      <SelectTrigger id="a_plot" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("activities.wholeFarm")}</SelectItem>
                        {(plots.data ?? [])
                          .filter((p) => !p.is_whole_farm)
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.area_ha ? `${p.name} - ${t("activities.hectares", { n: format.number(Number(p.area_ha), { maximumFractionDigits: 2 }) })}` : p.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>
                  {farmId
                    ? plotSize !== null && plotSize !== undefined
                      ? t("activities.plotSizeIs", { n: format.number(Number(plotSize), { maximumFractionDigits: 2 }) })
                      : t("activities.plotSizeUnknown")
                    : t("activities.chooseFarm")}
                </FieldDescription>
              </Field>
              <Field data-invalid={Boolean(errors.area_ha)}>
                <FieldLabel htmlFor="a_area">{t("activities.fields.area")}</FieldLabel>
                <Input id="a_area" inputMode="decimal" aria-invalid={Boolean(errors.area_ha)} {...form.register("area_ha")} />
                <FormFieldError error={errors.area_ha} />
              </Field>
              <Field data-invalid={Boolean(errors.labour_workers)}>
                <FieldLabel htmlFor="a_workers">{t("activities.fields.labourWorkers")}</FieldLabel>
                <Input id="a_workers" inputMode="numeric" aria-invalid={Boolean(errors.labour_workers)} {...form.register("labour_workers")} />
                <FormFieldError error={errors.labour_workers} />
              </Field>
              <Field data-invalid={Boolean(errors.labour_days)}>
                <FieldLabel htmlFor="a_labour">{t("activities.fields.labourDays")}</FieldLabel>
                <Input id="a_labour" inputMode="decimal" aria-invalid={Boolean(errors.labour_days)} {...form.register("labour_days")} />
                <FormFieldError error={errors.labour_days} />
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">{t("activities.costHint")}</p>
            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="a_notes">{t("activities.fields.notes")}</FieldLabel>
              <Textarea id="a_notes" rows={2} {...form.register("notes")} />
              <FormFieldError error={errors.notes} />
            </Field>

            <Field>
              <FieldLabel>{t("activities.fields.photos")}</FieldLabel>
              {activity?.id ? <ActivityPhotos activityId={activity.id} canEdit /> : null}
              {photos.length ? (
                <ul className="flex flex-wrap gap-2">
                  {photos.map((p, i) => (
                    <li key={`${p.name}-${i}`} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
                      <span className="max-w-40 truncate">{p.name}</span>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("common.remove")} onClick={() => setPhotos((list) => list.filter((_, j) => j !== i))}>
                        <X aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div>
                <Button type="button" variant="outline" size="sm" disabled={photos.length >= MAX_NEW_PHOTOS} onClick={() => fileRef.current?.click()}>
                  <Camera aria-hidden />
                  {t("activities.addPhotos")}
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={IMAGE_TYPES.join(",")}
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              <FieldDescription>{t("activities.photosHint", { max: MAX_NEW_PHOTOS })}</FieldDescription>
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="activity-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
