"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";
import type { CropChoice, SoilReportRow, Subsoil } from "@/lib/soil/report-data";

const IRRIGATION = ["drip", "furrow", "manual", "rainfed"] as const;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const NONE = "__none__";

type Choice = { crop: string; yield_goal: string; method: string };
type Values = {
  sample_id: string;
  programme_id: string;
  field_id: string;
  field_name: string;
  country: string;
  block: string;
  section: string;
  acres: string;
  previous_crop: string;
  compass: string;
  irrigation: string;
  submitted_by: string;
  received_on: string;
  reported_on: string;
  bulk_density: string;
  soil_volume: string;
  choices: Choice[];
  sub_ph: string;
  sub_moisture: string;
  sub_cec: string;
  comments: string;
  snapshot_summary: string;
};

const s = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (v: string) => {
  const x = v.trim().replace(",", ".");
  return x === "" ? null : Number(x);
};

function toValues(r: SoilReportRow | null, sampleId: string | null): Values {
  const choices = ((r?.crop_choices ?? []) as CropChoice[]).map((c) => ({ crop: c.crop, yield_goal: s(c.yield_goal), method: c.method ?? "" }));
  const sub = (r?.subsoil ?? {}) as Subsoil;
  return {
    sample_id: r?.sample_id ?? sampleId ?? "",
    programme_id: r?.programme_id ?? "",
    field_id: r?.field_id ?? "",
    field_name: r?.field_name ?? "",
    country: r?.country ?? "Tanzania",
    block: r?.block ?? "",
    section: r?.section ?? "",
    acres: s(r?.acres),
    previous_crop: r?.previous_crop ?? "",
    compass: r?.compass ?? "",
    irrigation: r?.irrigation ?? "",
    submitted_by: r?.submitted_by ?? "",
    received_on: r?.received_on ?? "",
    reported_on: r?.reported_on ?? new Date().toISOString().slice(0, 10),
    bulk_density: s(r?.bulk_density ?? 1.3),
    soil_volume: s(r?.soil_volume ?? 735),
    choices: choices.length ? choices : [{ crop: "", yield_goal: "", method: "" }],
    sub_ph: s(sub.ph),
    sub_moisture: s(sub.moisture),
    sub_cec: s(sub.cec),
    comments: r?.comments ?? "",
    snapshot_summary: r?.snapshot_summary ?? "",
  };
}

/** Header, crop choices, comments and summary of a soil report. New reports pick an approved sample. */
export function SoilReportForm({
  open,
  onOpenChange,
  report,
  sampleId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  report: SoilReportRow | null;
  sampleId?: string | null;
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations();
  const crops = useCrops();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [v, setV] = useState<Values>(() => toValues(report, sampleId ?? null));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the report each time the sheet opens
    setV(toValues(report, sampleId ?? null));
    setError(null);
  }, [open, report, sampleId]);

  const samples = useQuery({
    queryKey: ["approved-samples"],
    enabled: open && !report,
    queryFn: async () => {
      const { data, error: e } = await createClient()
        .from("soil_samples_list")
        .select("id, sample_code, farmer_name, farm_code, crop")
        .eq("status", "approved")
        .is("deleted_at", null)
        .order("sampled_on", { ascending: false })
        .limit(500);
      if (e) throw e;
      return data;
    },
  });
  const programmes = useQuery({
    queryKey: ["programmes", "active"],
    enabled: open,
    queryFn: async () => {
      const { data, error: e } = await createClient().from("crop_programmes").select("id, name, crop").eq("is_active", true).is("deleted_at", null).order("name");
      if (e) throw e;
      return data;
    },
  });

  const set = <K extends keyof Values>(k: K, value: Values[K]) => setV((x) => ({ ...x, [k]: value }));
  const setChoice = (i: number, patch: Partial<Choice>) => setV((x) => ({ ...x, choices: x.choices.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  const save = () => {
    if (!v.sample_id) return setError(t("soilReport.form.pickSample"));
    const numbers = [v.acres, v.bulk_density, v.soil_volume, v.sub_ph, v.sub_moisture, v.sub_cec, ...v.choices.map((c) => c.yield_goal)];
    if (numbers.some((x) => x.trim() !== "" && !Number.isFinite(num(x)))) return setError(t("soilReport.form.numbers"));
    const bd = num(v.bulk_density);
    if (bd === null || bd <= 0 || bd >= 3) return setError(t("soilReport.form.bulkDensity"));
    setError(null);
    startTransition(async () => {
      const row = {
        programme_id: v.programme_id || null,
        field_id: v.field_id.trim() || null,
        field_name: v.field_name.trim() || null,
        country: v.country.trim() || "Tanzania",
        block: v.block.trim() || null,
        section: v.section.trim() || null,
        acres: num(v.acres),
        previous_crop: v.previous_crop.trim() || null,
        compass: v.compass || null,
        irrigation: v.irrigation || null,
        submitted_by: v.submitted_by.trim() || null,
        received_on: v.received_on || null,
        reported_on: v.reported_on || null,
        bulk_density: bd,
        soil_volume: num(v.soil_volume) ?? 735,
        crop_choices: v.choices.filter((c) => c.crop).slice(0, 3).map((c) => ({ crop: c.crop, yield_goal: num(c.yield_goal), method: c.method.trim() || null })) as unknown as Json,
        subsoil: { ph: num(v.sub_ph), moisture: num(v.sub_moisture), cec: num(v.sub_cec) } as unknown as Json,
        comments: v.comments.trim() || null,
        snapshot_summary: v.snapshot_summary.trim() || null,
      };
      const db = createClient();
      const res = report
        ? await db.from("soil_reports").update(row).eq("id", report.id).select("id").single()
        : await db.from("soil_reports").insert({ ...row, sample_id: v.sample_id, report_code: "" }).select("id, report_code").single(); // report_code is set by the database trigger.
      if (res.error) return void toast.error(res.error.message);
      toast.success(report ? t("soilReport.form.saved") : t("soilReport.form.created"));
      await queryClient.invalidateQueries({ queryKey: ["soil-report"] });
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
      onSaved?.(res.data.id);
    });
  };

  const text = (k: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field>
      <FieldLabel htmlFor={`sr_${k}`}>{label}</FieldLabel>
      <Input id={`sr_${k}`} value={v[k] as string} onChange={(e) => set(k, e.target.value as never)} {...props} />
    </Field>
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,64rem)]" onInteractOutside={(e) => e.preventDefault()}>
        <SheetHeader className="border-b p-6">
          <SheetTitle>{report ? t("soilReport.form.editTitle") : t("soilReport.create")}</SheetTitle>
          <SheetDescription>{report ? report.report_code : t("soilReport.form.description")}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <form
            id="soil-report-form"
            noValidate
            className="space-y-6 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {!report ? (
              <Field>
                <FieldLabel htmlFor="sr_sample">{t("soilReport.fields.sampleId")} *</FieldLabel>
                <Select value={v.sample_id || undefined} onValueChange={(x) => set("sample_id", x)}>
                  <SelectTrigger id="sr_sample" className="w-full">
                    <SelectValue placeholder={t("soilReport.form.pickSample")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(samples.data ?? []).map((x) => (
                      <SelectItem key={x.id} value={x.id ?? ""}>
                        {x.sample_code} - {x.farmer_name} ({x.farm_code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>{t("soilReport.form.sampleHint")}</FieldDescription>
              </Field>
            ) : null}

            <FieldSet>
              <FieldLegend>{t("soilReport.sections.header")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {text("field_id", t("soilReport.fields.fieldId"), { maxLength: 60 })}
                {text("field_name", t("soilReport.fields.fieldName"), { maxLength: 120 })}
                {text("country", t("soilReport.fields.country"), { maxLength: 60 })}
                {text("block", t("soilReport.fields.block"), { maxLength: 60 })}
                {text("section", t("soilReport.fields.section"), { maxLength: 60 })}
                {text("acres", t("soilReport.fields.acres"), { inputMode: "decimal" })}
                {text("previous_crop", t("soilReport.fields.previousCrop"), { maxLength: 60 })}
                <Field>
                  <FieldLabel htmlFor="sr_compass">{t("soilReport.fields.compass")}</FieldLabel>
                  <Select value={v.compass || NONE} onValueChange={(x) => set("compass", x === NONE ? "" : x)}>
                    <SelectTrigger id="sr_compass" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>-</SelectItem>
                      {COMPASS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="sr_irrigation">{t("soilReport.fields.irrigation")}</FieldLabel>
                  <Select value={v.irrigation || NONE} onValueChange={(x) => set("irrigation", x === NONE ? "" : x)}>
                    <SelectTrigger id="sr_irrigation" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>-</SelectItem>
                      {IRRIGATION.map((c) => (
                        <SelectItem key={c} value={c}>
                          {t(`soil.options.${c}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {text("submitted_by", t("soilReport.fields.submittedBy"), { maxLength: 120 })}
                {text("received_on", t("soilReport.fields.received"), { type: "date" })}
                {text("reported_on", t("soilReport.fields.reported"), { type: "date" })}
              </div>
            </FieldSet>

            <FieldSet>
              <FieldLegend>{t("soilReport.form.calculation")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field className="sm:col-span-3">
                  <FieldLabel htmlFor="sr_programme">{t("soilReport.fields.programme")}</FieldLabel>
                  <Select value={v.programme_id || NONE} onValueChange={(x) => set("programme_id", x === NONE ? "" : x)}>
                    <SelectTrigger id="sr_programme" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("soilReport.form.programmeAuto")}</SelectItem>
                      {(programmes.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {text("bulk_density", t("soilReport.fields.bulkDensity"), { inputMode: "decimal" })}
                {text("soil_volume", t("soilReport.fields.soilVolume"), { inputMode: "decimal" })}
              </div>
              <FieldDescription>{t("soilReport.form.bulkHint")}</FieldDescription>
            </FieldSet>

            <FieldSet>
              <FieldLegend>{t("soilReport.form.choices")}</FieldLegend>
              {v.choices.map((c, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_8rem_1fr_auto]">
                  <Select value={c.crop || undefined} onValueChange={(x) => setChoice(i, { crop: x })}>
                    <SelectTrigger className="w-full" aria-label={t("soilReport.cols.choice", { n: i + 1 })}>
                      <SelectValue placeholder={t("soilReport.cols.choice", { n: i + 1 })} />
                    </SelectTrigger>
                    <SelectContent>
                      {(crops.data ?? []).map((x) => (
                        <SelectItem key={x.code} value={x.code}>
                          {x.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input inputMode="decimal" placeholder={t("soilReport.form.yieldPlaceholder")} aria-label={t("soilReport.cols.yieldGoal")} value={c.yield_goal} onChange={(e) => setChoice(i, { yield_goal: e.target.value })} />
                  <Input placeholder={t("soilReport.cols.application")} aria-label={t("soilReport.cols.application")} maxLength={80} value={c.method} onChange={(e) => setChoice(i, { method: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon" aria-label={t("common.delete")} onClick={() => setV((x) => ({ ...x, choices: x.choices.length > 1 ? x.choices.filter((_, j) => j !== i) : [{ crop: "", yield_goal: "", method: "" }] }))}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ))}
              {v.choices.length < 3 ? (
                <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setV((x) => ({ ...x, choices: [...x.choices, { crop: "", yield_goal: "", method: "" }] }))}>
                  <Plus aria-hidden />
                  {t("soilReport.form.addChoice")}
                </Button>
              ) : null}
            </FieldSet>

            <FieldSet>
              <FieldLegend>{t("soilReport.form.subsoil")}</FieldLegend>
              <div className="grid gap-4 sm:grid-cols-3">
                {text("sub_ph", t("soilReport.cols.ph"), { inputMode: "decimal" })}
                {text("sub_moisture", t("soilReport.cols.moisture"), { inputMode: "decimal" })}
                {text("sub_cec", t("soilReport.cols.cec"), { inputMode: "decimal" })}
              </div>
            </FieldSet>

            <Field>
              <FieldLabel htmlFor="sr_summary">{t("soilReport.fields.summary")}</FieldLabel>
              <Textarea id="sr_summary" rows={3} maxLength={2000} value={v.snapshot_summary} onChange={(e) => set("snapshot_summary", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="sr_comments">{t("soilReport.sections.comments")}</FieldLabel>
              <Textarea id="sr_comments" rows={6} maxLength={6000} value={v.comments} onChange={(e) => set("comments", e.target.value)} />
            </Field>
            {error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p> : null}
          </form>
        </ScrollArea>
        <SheetFooter className="flex-row justify-end border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="soil-report-form" disabled={pending}>
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
