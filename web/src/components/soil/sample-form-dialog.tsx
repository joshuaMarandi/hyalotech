"use client";

import { useEffect, useState, useTransition } from "react";
import { Crosshair, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropNames } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { sampleSchema, type SampleInput } from "@/lib/validation";
import { useFarmPlots } from "./soil-data";
import { useFormatArea } from "@/components/shared/area-value";

type Point = { lat: string; lng: string; label: string; accuracy: number | null };
const emptyPoint = (): Point => ({ lat: "", lng: "", label: "", accuracy: null });
const inTanzania = (lat: number, lng: number) => lat >= -12.5 && lat <= -0.5 && lng >= 29 && lng <= 41;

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
  const formatArea = useFormatArea();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const form = useForm<SampleInput>({ resolver: zodResolver(sampleSchema), defaultValues: empty() });
  const { errors } = form.formState;
  const [plotId, setPlotId] = useState("");
  const [points, setPoints] = useState<Point[]>([emptyPoint()]);
  const [pointError, setPointError] = useState<string | null>(null);
  const farmId = useWatch({ control: form.control, name: "farm_id" });
  const plots = useFarmPlots(farmId || null);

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
    if (!open) return;
    form.reset(empty());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the plot and points each time the dialog opens
    setPlotId("");
    setPoints([emptyPoint()]);
    setPointError(null);
  }, [open, form]);

  const setPoint = (i: number, patch: Partial<Point>) => setPoints((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const locate = (i: number) => {
    if (!navigator.geolocation) return void toast.error(t("soil.points.noGps"));
    navigator.geolocation.getCurrentPosition(
      (pos) => setPoint(i, { lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6), accuracy: Math.round(pos.coords.accuracy) }),
      () => toast.error(t("soil.points.gpsFailed")),
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  };

  /** Points with both numbers; null when a point is half filled or outside Tanzania. */
  const cleanPoints = () => {
    const out: { lat: number; lng: number; label: string | null; accuracy: number | null }[] = [];
    for (const p of points) {
      if (!p.lat.trim() && !p.lng.trim()) continue;
      const lat = Number(p.lat.replace(",", "."));
      const lng = Number(p.lng.replace(",", "."));
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inTanzania(lat, lng)) return null;
      out.push({ lat, lng, label: p.label.trim() || null, accuracy: p.accuracy });
    }
    return out;
  };

  const onSubmit = form.handleSubmit((v) => {
    const pts = cleanPoints();
    if (!pts) return void setPointError(t("soil.points.invalid"));
    setPointError(null);
    startTransition(async () => {
      const db = createClient();
      const first = pts[0];
      const { data, error } = await db
        .from("soil_samples")
        .insert({
          farm_id: v.farm_id,
          plot_id: plotId || null,
          sampled_on: v.sampled_on,
          depth_cm: Number(v.depth_cm),
          lat: first?.lat ?? null,
          lng: first?.lng ?? null,
          gps_accuracy_m: first?.accuracy ?? null,
          notes: v.notes || null,
        })
        .select("id, sample_code")
        .single();
      if (error) return void toast.error(error.message);
      // Point 1 comes from the sample itself; add its label and the other points.
      if (first?.label) await db.from("soil_sample_points").update({ label: first.label }).eq("sample_id", data.id).eq("position", 1);
      if (pts.length > 1) {
        const { error: pErr } = await db
          .from("soil_sample_points")
          .insert(pts.slice(1).map((p, i) => ({ sample_id: data.id, position: i + 2, lat: p.lat, lng: p.lng, label: p.label, accuracy_m: p.accuracy })));
        if (pErr) toast.error(pErr.message);
      }
      toast.success(t("soil.created", { code: data.sample_code }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
      onCreated?.(data.id);
    });
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[94svh] overflow-y-auto sm:max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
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
                      setPlotId("");
                    }}
                  >
                    <SelectTrigger id="s_farm" className="w-full" aria-invalid={Boolean(errors.farm_id)}>
                      <SelectValue placeholder={farmer ? t("soil.selectFarm") : t("soil.selectFarmerFirst")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(farms.data ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.farm_code} - {f.name || cropName(f.crop)} ({formatArea(Number(f.size_ha) * 10000)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {farmer && farms.data?.length === 0 ? <FieldDescription>{t("soil.noFarms")}</FieldDescription> : null}
              <FormFieldError error={errors.farm_id} />
            </Field>
            <Field>
              <FieldLabel htmlFor="s_plot">{t("soil.fields.plot")}</FieldLabel>
              <Select value={plotId || "__whole__"} disabled={!farmId} onValueChange={(v) => setPlotId(v === "__whole__" ? "" : v)}>
                <SelectTrigger id="s_plot" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__whole__">{t("soil.wholeFarm")}</SelectItem>
                  {(plots.data ?? [])
                    .filter((p) => !p.is_whole_farm)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                        {p.area_ha ? ` (${p.area_ha} ha)` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <FieldDescription>{t("soil.points.plotHint")}</FieldDescription>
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
            </div>
            <Field data-invalid={Boolean(pointError)}>
              <FieldLabel>{t("soil.fields.points")}</FieldLabel>
              <FieldDescription>{t("soil.points.hint")}</FieldDescription>
              <div className="space-y-2">
                {points.map((p, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto_auto] items-center gap-2">
                    <Input inputMode="decimal" placeholder={t("farms.fields.lat")} aria-label={`${t("farms.fields.lat")} ${i + 1}`} value={p.lat} onChange={(e) => setPoint(i, { lat: e.target.value, accuracy: null })} />
                    <Input inputMode="decimal" placeholder={t("farms.fields.lng")} aria-label={`${t("farms.fields.lng")} ${i + 1}`} value={p.lng} onChange={(e) => setPoint(i, { lng: e.target.value, accuracy: null })} />
                    <Input placeholder={t("soil.points.label")} maxLength={60} aria-label={`${t("soil.points.label")} ${i + 1}`} value={p.label} onChange={(e) => setPoint(i, { label: e.target.value })} />
                    <Button type="button" variant="outline" size="icon" aria-label={t("soil.points.useLocation")} onClick={() => locate(i)}>
                      <Crosshair aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("soil.points.remove")}
                      onClick={() => setPoints((ps) => (ps.length > 1 ? ps.filter((_, j) => j !== i) : [emptyPoint()]))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setPoints((ps) => [...ps, emptyPoint()])} disabled={points.length >= 50}>
                <Plus aria-hidden />
                {t("soil.points.add")}
              </Button>
              {pointError ? <p className="text-sm text-danger">{pointError}</p> : null}
            </Field>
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
            {pending ? t("common.saving") : t("soil.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
