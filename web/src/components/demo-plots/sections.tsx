"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { FieldSpec, FormValues } from "@/components/shared/crud/record-form-dialog";
import type { Translate } from "@/components/shared/crud/crud-page";
import { useDay, useMoney } from "@/components/finance/shared";
import type { DemoPlotRow } from "@/lib/datasets";
import { BLOCK_TYPES, DEMO, list, num, opts, str, txt } from "@/lib/demo-plots/options";
import { AreaValue } from "@/components/shared/area-value";
import type { Json } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { PlotSection } from "./plot-section";
import { SubRecords, type Row } from "./sub-records";
import { currentPosition } from "./shared";

const db = () => createClient() as unknown as SupabaseClient;

type SectionProps = {
  plot: DemoPlotRow;
  /** The user may change this plot and it is not closed. */
  editable: boolean;
  /** Field records are allowed: approved and not closed. */
  active: boolean;
  approver: boolean;
};

export type Block = { id: string; code: string; name: string; kind: string; area_m2: number };

export function useBlocks(plotId: string) {
  return useQuery({
    queryKey: ["demo-sub", "blocks-options", plotId],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_blocks").select("id, code, name, kind, area_m2").eq("plot_id", plotId).order("sort").order("code");
      if (error) throw error;
      return data as Block[];
    },
  });
}

function useT() {
  const t = useTranslations() as unknown as Translate;
  return { t, f: (k: string) => t(`demo.fields.${k}`), o: (g: keyof typeof DEMO, v: unknown) => (v ? t(`demo.options.${g}.${String(v)}`) : "-") };
}

const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

function useNum() {
  const format = useFormatter();
  return (v: unknown, digits = 1) => (n(v) === null ? "-" : format.number(n(v)!, { maximumFractionDigits: digits }));
}

function blockLabel(blocks: Block[] | undefined, id: unknown) {
  const b = blocks?.find((x) => x.id === id);
  return b ? `${b.code} ${b.name}` : "-";
}

/* A2. Comparison blocks */
export function BlocksSection({ plot, editable, approver }: SectionProps) {
  const { t, f, o } = useT();
  const fmt = useNum();
  const draft = plot.status === "draft";
  const fields: FieldSpec[] = [
    { name: "code", type: "text", label: f("blockCode"), required: true, span: "third", hint: t("demo.hints.blockCode") },
    { name: "name", type: "text", label: f("blockName"), required: true, span: "third" },
    {
      name: "block_type",
      type: "select",
      label: f("blockType"),
      options: BLOCK_TYPES.map((k) => ({ value: k, label: t(`demo.blockTypes.${k}.label`), description: t(`demo.blockTypes.${k}.purpose`) })),
      required: true,
      span: "third",
    },
    { name: "practice", type: "text", label: f("practice"), span: "half" },
    { name: "rate", type: "number", label: f("rate"), span: "third" },
    { name: "rate_unit", type: "text", label: f("rateUnit"), span: "third" },
    {
      name: "boundary",
      type: "mapping",
      label: f("blockMap"),
      required: true,
      span: "full",
      areaField: "area_m2",
      boundaryOnly: true,
      start: plot.lat !== null && plot.lng !== null ? { lat: Number(plot.lat), lng: Number(plot.lng) } : null,
    },
    { name: "area_m2", type: "hidden", label: f("areaM2"), required: true },
    { name: "sort", type: "number", integer: true, label: f("sort"), span: "third" },
    { name: "baseline_notes", type: "textarea", label: f("blockBaseline"), span: "full", rows: 2 },
  ];
  return (
    <SubRecords
      plotId={plot.id!}
      table="demo_plot_blocks"
      order="sort"
      title={t("demo.sections.blocks")}
      description={t("demo.hints.blocks")}
      canAdd={editable && (draft || approver)}
      canChange={editable && (draft || approver)}
      columns={[
        { key: "code", label: f("blockCode") },
        { key: "name", label: f("blockName") },
        {
          key: "block_type",
          label: f("blockType"),
          render: (r) => (
            <Badge variant={r.kind === "control" ? "outline" : "info"} title={r.block_type ? t(`demo.blockTypes.${r.block_type}.purpose`) : undefined}>
              {r.block_type ? t(`demo.blockTypes.${r.block_type}.label`) : o("blockKind", r.kind)}
            </Badge>
          ),
        },
        { key: "practice", label: f("practice"), render: (r) => [r.practice, r.rate ? `${fmt(r.rate, 3)} ${str(r.rate_unit)}` : ""].filter(Boolean).join(" · ") || "-" },
        { key: "area_m2", label: f("area"), numeric: true, render: (r) => (r.area_m2 === null ? "-" : <AreaValue m2={Number(r.area_m2)} />) },
      ]}
      fields={fields}
      bounds={{ area_m2: [0.01, 1e9], rate: [0, 1e9], sort: [0, 999] }}
      toValues={(r) => ({
        code: str(r?.code),
        name: str(r?.name),
        block_type: str(r?.block_type),
        practice: str(r?.practice),
        rate: str(r?.rate),
        rate_unit: str(r?.rate_unit),
        boundary: r?.boundary ? JSON.stringify(r.boundary) : "",
        area_m2: str(r?.area_m2),
        sort: str(r?.sort ?? 0),
        baseline_notes: str(r?.baseline_notes),
      })}
      toRow={(v) => ({
        code: txt(v.code),
        name: txt(v.name),
        block_type: txt(v.block_type),
        // The database sets product or control from the type; this keeps the row valid before it does.
        kind: ["negative_control", "farmer_practice", "standard_control"].includes(String(v.block_type)) ? "control" : "product",
        practice: txt(v.practice),
        rate: num(v.rate),
        rate_unit: txt(v.rate_unit),
        boundary: txt(v.boundary) ? (JSON.parse(String(v.boundary)) as Json) : null,
        area_m2: num(v.area_m2),
        sort: num(v.sort) ?? 0,
        baseline_notes: txt(v.baseline_notes),
      })}
    />
  );
}

/* C. Baseline soil and site: the results come from the linked soil sample. */
export function BaselineSection({ plot, editable }: SectionProps) {
  const { t, f } = useT();
  const fmt = useNum();
  const samples = useQuery({
    queryKey: ["demo-soil-samples", plot.host_farmer_id ?? "any"],
    queryFn: async () => {
      let q = db().from("soil_samples_list").select("id, sample_code, sampled_on, status").order("sampled_on", { ascending: false }).limit(200);
      if (plot.host_farmer_id) q = q.eq("farmer_id", plot.host_farmer_id);
      const { data, error } = await q;
      if (error) throw error;
      return (data as { id: string; sample_code: string; sampled_on: string | null }[]).map((s) => ({ value: s.id, label: [s.sample_code, s.sampled_on].filter(Boolean).join(" · ") }));
    },
  });
  const values = useQuery({
    queryKey: ["demo-soil-values", plot.soil_sample_id],
    enabled: Boolean(plot.soil_sample_id),
    queryFn: async () => {
      const { data, error } = await db()
        .from("soil_result_values")
        .select("value_num, value_text, soil_parameters(code, name_en, name_sw, unit, display_order)")
        .eq("sample_id", plot.soil_sample_id!);
      if (error) throw error;
      type P = { code: string; name_en: string; name_sw: string; unit: string; display_order: number };
      return (data as unknown as { value_num: number | null; value_text: string | null; soil_parameters: P | null }[])
        .filter((v) => v.soil_parameters)
        .sort((a, b) => a.soil_parameters!.display_order - b.soil_parameters!.display_order);
    },
  });
  const sw = useLocale() === "sw";
  const fields: FieldSpec[] = [
    { name: "soil_sample_id", type: "select", label: f("soilSample"), options: samples.data ?? [], allowNone: t("demo.noSample"), span: "half", hint: t("demo.hints.soilSample") },
    { name: "baseline_weeds", type: "text", label: f("weeds"), span: "half" },
    { name: "baseline_slope", type: "text", label: f("slope"), span: "third" },
    { name: "baseline_drainage", type: "text", label: f("drainage"), span: "third" },
    { name: "baseline_notes", type: "textarea", label: f("baselineNotes"), span: "full", rows: 3 },
  ];
  return (
    <PlotSection
      plotId={plot.id!}
      title={t("demo.sections.baseline")}
      canEdit={editable}
      items={[
        { label: f("soilSample"), value: plot.soil_sample_code },
        { label: f("weeds"), value: plot.baseline_weeds },
        { label: f("slope"), value: plot.baseline_slope },
        { label: f("drainage"), value: plot.baseline_drainage },
        { label: f("baselineNotes"), value: plot.baseline_notes, wide: true },
      ]}
      fields={fields}
      values={{
        soil_sample_id: str(plot.soil_sample_id),
        baseline_weeds: str(plot.baseline_weeds),
        baseline_slope: str(plot.baseline_slope),
        baseline_drainage: str(plot.baseline_drainage),
        baseline_notes: str(plot.baseline_notes),
      }}
      toRow={(v) => ({
        soil_sample_id: txt(v.soil_sample_id),
        baseline_weeds: txt(v.baseline_weeds),
        baseline_slope: txt(v.baseline_slope),
        baseline_drainage: txt(v.baseline_drainage),
        baseline_notes: txt(v.baseline_notes),
      })}
    >
      {!plot.soil_sample_id ? (
        <p className="text-sm text-muted-foreground">{t("demo.hints.noSoil")}</p>
      ) : values.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : !values.data?.length ? (
        <p className="text-sm text-muted-foreground">{t("demo.hints.noSoilResults")}</p>
      ) : (
        <dl className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3 xl:grid-cols-6">
          {values.data.map((v) => (
            <div key={v.soil_parameters!.code} className="min-w-0">
              <dt className="truncate text-xs text-muted-foreground">{sw ? v.soil_parameters!.name_sw : v.soil_parameters!.name_en}</dt>
              <dd className="text-sm tabular-nums">
                {v.value_text ?? fmt(v.value_num, 3)} <span className="text-xs text-muted-foreground">{v.soil_parameters!.unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </PlotSection>
  );
}

/* D and G. Land preparation and crop care logs */
export function LogSection({ plot, active, kind }: SectionProps & { kind: "land_preparation" | "crop_care" }) {
  const { t, f, o } = useT();
  const day = useDay();
  const money = useMoney();
  const blocks = useBlocks(plot.id!);
  const group = kind === "land_preparation" ? "landActivity" : "careActivity";
  const fields: FieldSpec[] = [
    { name: "done_on", type: "date", label: f("date"), required: true, span: "third" },
    { name: "activity", type: "select", label: f("activity"), options: opts(t, group), required: true, span: "third" },
    { name: "activity_other", type: "text", label: f("activityOther"), span: "third" },
    { name: "method", type: "text", label: f("method"), span: "half" },
    { name: "block_ids", type: "multi", label: f("blocks"), options: (blocks.data ?? []).map((b) => ({ value: b.id, label: `${b.code} ${b.name}` })), span: "half", hint: t("demo.hints.allBlocks") },
    { name: "workers", type: "number", integer: true, label: f("workers"), span: "third" },
    { name: "hours", type: "number", label: f("hours"), span: "third" },
    { name: "days", type: "number", label: f("days"), span: "third" },
    { name: "cost_tzs", type: "number", label: f("costTzs"), span: "third", hint: t("demo.hints.costOnce") },
    { name: "notes", type: "textarea", label: f("notes"), span: "full", rows: 2 },
  ];
  return (
    <SubRecords
      plotId={plot.id!}
      table="demo_plot_logs"
      match={{ kind }}
      order="done_on"
      title={t(kind === "land_preparation" ? "demo.sections.land" : "demo.sections.care")}
      canAdd={active}
      canChange={active}
      columns={[
        { key: "done_on", label: f("date"), render: (r) => day(str(r.done_on)) },
        { key: "activity", label: f("activity"), render: (r) => (r.activity === "other" && r.activity_other ? str(r.activity_other) : o(group, r.activity)) },
        { key: "method", label: f("method") },
        {
          key: "block_ids",
          label: f("blocks"),
          render: (r) => (list(r.block_ids as string[]).length ? list(r.block_ids as string[]).map((id) => blockLabel(blocks.data, id)).join(", ") : t("demo.allBlocks")),
        },
        { key: "workers", label: f("labour"), render: (r) => [r.workers ? `${str(r.workers)} ${t("demo.workers")}` : "", r.days ? `${str(r.days)} ${t("demo.daysShort")}` : "", r.hours ? `${str(r.hours)} h` : ""].filter(Boolean).join(" · ") || "-" },
        { key: "cost_tzs", label: f("costTzs"), numeric: true, render: (r) => money(r.cost_tzs as number) || "-" },
      ]}
      fields={fields}
      bounds={{ workers: [0, 10000], hours: [0, 100000], days: [0, 10000], cost_tzs: [0, 1e12] }}
      toValues={(r) => ({
        done_on: str(r?.done_on),
        activity: str(r?.activity),
        activity_other: str(r?.activity_other),
        method: str(r?.method),
        block_ids: (r?.block_ids as string[] | undefined) ?? [],
        workers: str(r?.workers),
        hours: str(r?.hours),
        days: str(r?.days),
        cost_tzs: str(r?.cost_tzs),
        notes: str(r?.notes),
      })}
      toRow={(v) => ({
        done_on: txt(v.done_on),
        activity: txt(v.activity),
        activity_other: v.activity === "other" ? txt(v.activity_other) : null,
        method: txt(v.method),
        block_ids: list(v.block_ids),
        workers: num(v.workers),
        hours: num(v.hours),
        days: num(v.days),
        cost_tzs: num(v.cost_tzs),
        notes: txt(v.notes),
      })}
    />
  );
}

/* E. Planting */
export function PlantingSection({ plot, active, editable }: SectionProps) {
  const { t, f, o } = useT();
  const day = useDay();
  const fmt = useNum();
  const fields: FieldSpec[] = [
    { name: "planted_on", type: "date", label: f("plantedOn"), required: true, span: "third", hint: t("demo.hints.plantedOn") },
    { name: "planting_method", type: "select", label: f("plantingMethod"), options: opts(t, "plantingMethod"), allowNone: "-", span: "third" },
    { name: "seed_source", type: "text", label: f("seedSource"), span: "third" },
    { name: "seed_rate", type: "number", label: f("seedRate"), span: "third" },
    { name: "seed_rate_unit", type: "text", label: f("seedRateUnit"), span: "third" },
    { name: "row_spacing_cm", type: "number", label: f("rowSpacing"), span: "third" },
    { name: "plant_spacing_cm", type: "number", label: f("plantSpacing"), span: "third" },
    { name: "seed_treatment", type: "select", label: f("seedTreatment"), options: opts(t, "seedTreatment"), allowNone: "-", span: "third" },
    { name: "seed_treatment_product", type: "text", label: f("seedTreatmentProduct"), span: "third" },
    { name: "germination_check_on", type: "date", label: f("germinationCheck"), span: "third" },
    { name: "visit_interval_days", type: "number", integer: true, label: f("visitInterval"), required: true, span: "third", hint: t("demo.hints.visitInterval") },
  ];
  return (
    <div className="space-y-6">
      <PlotSection
        plotId={plot.id!}
        title={t("demo.sections.planting")}
        description={plot.status === "draft" ? t("demo.hints.afterApproval") : undefined}
        canEdit={active && editable}
        items={[
          { label: f("plantedOn"), value: day(plot.planted_on) },
          { label: f("plantingMethod"), value: o("plantingMethod", plot.planting_method) },
          { label: f("seedSource"), value: plot.seed_source },
          { label: f("seedRate"), value: plot.seed_rate ? `${fmt(plot.seed_rate, 3)} ${str(plot.seed_rate_unit)}` : null },
          { label: f("spacing"), value: plot.row_spacing_cm || plot.plant_spacing_cm ? `${fmt(plot.row_spacing_cm)} × ${fmt(plot.plant_spacing_cm)} cm` : null },
          { label: f("seedTreatment"), value: [plot.seed_treatment ? o("seedTreatment", plot.seed_treatment) : "", str(plot.seed_treatment_product)].filter(Boolean).join(" · ") },
          { label: f("germinationCheck"), value: day(plot.germination_check_on) },
          { label: f("visitInterval"), value: t("demo.everyDays", { days: plot.visit_interval_days ?? 14 }) },
        ]}
        fields={fields}
        bounds={{ seed_rate: [0.001, 1e6], row_spacing_cm: [0.1, 10000], plant_spacing_cm: [0.1, 10000], visit_interval_days: [1, 120] }}
        values={{
          planted_on: str(plot.planted_on),
          planting_method: str(plot.planting_method),
          seed_source: str(plot.seed_source),
          seed_rate: str(plot.seed_rate),
          seed_rate_unit: str(plot.seed_rate_unit),
          row_spacing_cm: str(plot.row_spacing_cm),
          plant_spacing_cm: str(plot.plant_spacing_cm),
          seed_treatment: str(plot.seed_treatment),
          seed_treatment_product: str(plot.seed_treatment_product),
          germination_check_on: str(plot.germination_check_on),
          visit_interval_days: str(plot.visit_interval_days ?? 14),
        }}
        toRow={(v) => ({
          planted_on: txt(v.planted_on),
          planting_method: txt(v.planting_method),
          seed_source: txt(v.seed_source),
          seed_rate: num(v.seed_rate),
          seed_rate_unit: txt(v.seed_rate_unit),
          row_spacing_cm: num(v.row_spacing_cm),
          plant_spacing_cm: num(v.plant_spacing_cm),
          seed_treatment: txt(v.seed_treatment),
          seed_treatment_product: v.seed_treatment === "none" ? null : txt(v.seed_treatment_product),
          germination_check_on: txt(v.germination_check_on),
          visit_interval_days: num(v.visit_interval_days) ?? 14,
        })}
      />
      <SubRecords
        plotId={plot.id!}
        table="demo_plot_blocks"
        order="sort"
        title={t("demo.sections.germination")}
        canAdd={false}
        canChange={active}
        columns={[
          { key: "code", label: f("blockCode"), render: (r) => `${str(r.code)} ${str(r.name)}` },
          { key: "germination_pct", label: f("germination"), numeric: true, render: (r) => (r.germination_pct === null ? "-" : `${fmt(r.germination_pct)}%`) },
          { key: "planting_notes", label: f("notes") },
        ]}
        fields={[
          { name: "germination_pct", type: "number", label: f("germination"), span: "third" },
          { name: "planting_notes", type: "textarea", label: f("notes"), span: "full", rows: 2 },
        ]}
        bounds={{ germination_pct: [0, 100] }}
        toValues={(r) => ({ germination_pct: str(r?.germination_pct), planting_notes: str(r?.planting_notes) })}
        toRow={(v) => ({ germination_pct: num(v.germination_pct), planting_notes: txt(v.planting_notes) })}
        noDelete
      />
    </div>
  );
}

/* F. Product application calendar and log */
export function ApplicationsSection({ plot, active }: SectionProps) {
  const { t, f, o } = useT();
  const day = useDay();
  const money = useMoney();
  const fmt = useNum();
  const blocks = useBlocks(plot.id!);
  const fields: FieldSpec[] = [
    { name: "block_id", type: "select", label: f("block"), options: (blocks.data ?? []).map((b) => ({ value: b.id, label: `${b.code} ${b.name}` })), required: true, span: "third" },
    { name: "product", type: "text", label: f("product"), required: true, span: "third" },
    { name: "dap", type: "number", integer: true, label: f("dap"), required: true, span: "third", hint: t("demo.hints.dap") },
    { name: "rate", type: "number", label: f("rate"), span: "third" },
    { name: "rate_unit", type: "text", label: f("rateUnit"), span: "third" },
    { name: "method", type: "text", label: f("method"), span: "third" },
    { name: "status", type: "select", label: f("applicationStatus"), options: opts(t, "applicationStatus"), required: true, span: "third" },
    { name: "done_on", type: "date", label: f("doneOn"), span: "third" },
    { name: "weather", type: "select", label: f("weather"), options: opts(t, "weather"), allowNone: "-", span: "third" },
    { name: "qty_used", type: "number", label: f("qtyUsed"), span: "third" },
    { name: "qty_unit", type: "text", label: f("qtyUnit"), span: "third" },
    { name: "batch_numbers", type: "text", label: f("batchNumbers"), span: "third" },
    { name: "applied_by", type: "text", label: f("appliedBy"), span: "third" },
    { name: "cost_tzs", type: "number", label: f("costTzs"), span: "third", hint: t("demo.hints.costOnce") },
    { name: "reason", type: "textarea", label: f("reason"), span: "full", rows: 2, hint: t("demo.hints.reason") },
    { name: "notes", type: "textarea", label: f("notes"), span: "full", rows: 2 },
  ];
  return (
    <SubRecords
      plotId={plot.id!}
      table="demo_plot_applications"
      listTable="demo_plot_applications_list"
      order="dap"
      title={t("demo.sections.applications")}
      description={plot.planted_on ? t("demo.hints.plannedFrom", { date: day(plot.planted_on) }) : t("demo.hints.plannedNoPlanting")}
      canAdd={active}
      canChange={active}
      columns={[
        { key: "block_code", label: f("block") },
        { key: "product", label: f("product"), render: (r) => [str(r.product), r.rate ? `${fmt(r.rate, 3)} ${str(r.rate_unit)}` : ""].filter(Boolean).join(" · ") },
        { key: "dap", label: f("dap"), numeric: true },
        {
          key: "planned_on",
          label: f("plannedOn"),
          render: (r) => (
            <span className={r.overdue ? "text-danger" : undefined}>
              {r.planned_on ? day(str(r.planned_on)) : "-"}
              {r.overdue ? ` · ${t("demo.overdue")}` : ""}
            </span>
          ),
        },
        { key: "done_on", label: f("doneOn"), render: (r) => day(str(r.done_on)) || "-" },
        { key: "status", label: f("applicationStatus"), render: (r) => o("applicationStatus", r.status) },
        { key: "cost_tzs", label: f("costTzs"), numeric: true, render: (r) => money(r.cost_tzs as number) || "-" },
      ]}
      fields={fields}
      bounds={{ dap: [0, 400], rate: [0, 1e9], qty_used: [0, 1e9], cost_tzs: [0, 1e12] }}
      toValues={(r) => ({
        block_id: str(r?.block_id),
        product: str(r?.product),
        dap: str(r?.dap),
        rate: str(r?.rate),
        rate_unit: str(r?.rate_unit),
        method: str(r?.method),
        status: str(r?.status ?? "planned"),
        done_on: str(r?.done_on),
        weather: str(r?.weather),
        qty_used: str(r?.qty_used),
        qty_unit: str(r?.qty_unit),
        batch_numbers: str(r?.batch_numbers),
        applied_by: str(r?.applied_by),
        cost_tzs: str(r?.cost_tzs),
        reason: str(r?.reason),
        notes: str(r?.notes),
      })}
      toRow={(v) => ({
        block_id: txt(v.block_id),
        product: txt(v.product),
        dap: num(v.dap),
        rate: num(v.rate),
        rate_unit: txt(v.rate_unit),
        method: txt(v.method),
        status: txt(v.status),
        done_on: txt(v.done_on),
        weather: txt(v.weather),
        qty_used: num(v.qty_used),
        qty_unit: txt(v.qty_unit),
        batch_numbers: txt(v.batch_numbers),
        applied_by: txt(v.applied_by),
        cost_tzs: num(v.cost_tzs),
        reason: txt(v.reason),
        notes: txt(v.notes),
      })}
    />
  );
}

/* H. Monitoring visits, with the officer's GPS position */
export function VisitsSection({ plot, active }: SectionProps) {
  const { t, f, o } = useT();
  const format = useFormatter();
  const day = useDay();
  const fmt = useNum();
  const fields: FieldSpec[] = [
    { name: "visited_at", type: "datetime", label: f("visitedAt"), required: true, span: "third" },
    { name: "growth_stage", type: "select", label: f("growthStage"), options: opts(t, "growthStage"), allowNone: "-", span: "third" },
    { name: "vigour", type: "number", integer: true, label: f("vigour"), span: "third", hint: t("demo.hints.vigour") },
    { name: "plant_stand", type: "number", label: f("plantStand"), span: "third" },
    { name: "plant_height_cm", type: "number", label: f("plantHeight"), span: "third" },
    { name: "pest_pct", type: "number", label: f("pestPct"), span: "third" },
    { name: "disease_pct", type: "number", label: f("diseasePct"), span: "third" },
    { name: "lat", type: "number", label: f("lat"), required: true, span: "third", hint: t("demo.hints.visitGps") },
    { name: "lng", type: "number", label: f("lng"), required: true, span: "third" },
    { name: "problems", type: "textarea", label: f("problems"), span: "full", rows: 2 },
    { name: "action_agreed", type: "textarea", label: f("actionAgreed"), span: "full", rows: 2 },
    { name: "farmer_comments", type: "textarea", label: f("farmerComments"), span: "full", rows: 2 },
  ];
  const now = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  return (
    <SubRecords
      plotId={plot.id!}
      table="demo_plot_visits"
      order="visit_no"
      title={t("demo.sections.visits")}
      description={
        plot.next_visit_due ? t("demo.hints.nextVisit", { date: day(plot.next_visit_due), days: plot.visit_interval_days ?? 14 }) : t("demo.everyDays", { days: plot.visit_interval_days ?? 14 })
      }
      canAdd={active}
      canChange={active}
      prepare={async () => {
        const p = await currentPosition();
        return { visited_at: now(), lat: p ? String(p.lat) : "", lng: p ? String(p.lng) : "" };
      }}
      columns={[
        { key: "visit_no", label: f("visitNo"), numeric: true },
        { key: "visited_at", label: f("visitedAt"), render: (r) => format.dateTime(new Date(str(r.visited_at)), { dateStyle: "medium", timeStyle: "short" }) },
        { key: "growth_stage", label: f("growthStage"), render: (r) => o("growthStage", r.growth_stage) },
        { key: "vigour", label: f("vigour"), numeric: true },
        { key: "pest_pct", label: f("pestDisease"), numeric: true, render: (r) => `${fmt(r.pest_pct)}% / ${fmt(r.disease_pct)}%` },
        { key: "lat", label: "GPS", render: (r) => `${fmt(r.lat, 5)}, ${fmt(r.lng, 5)}` },
        { key: "problems", label: f("problems") },
      ]}
      fields={fields}
      bounds={{ vigour: [1, 5], plant_stand: [0, 1e7], plant_height_cm: [0, 10000], pest_pct: [0, 100], disease_pct: [0, 100], lat: [-90, 90], lng: [-180, 180] }}
      toValues={(r) => ({
        visited_at: r?.visited_at ? (() => {
          const d = new Date(str(r.visited_at));
          d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
          return d.toISOString().slice(0, 16);
        })() : "",
        growth_stage: str(r?.growth_stage),
        vigour: str(r?.vigour),
        plant_stand: str(r?.plant_stand),
        plant_height_cm: str(r?.plant_height_cm),
        pest_pct: str(r?.pest_pct),
        disease_pct: str(r?.disease_pct),
        lat: str(r?.lat),
        lng: str(r?.lng),
        problems: str(r?.problems),
        action_agreed: str(r?.action_agreed),
        farmer_comments: str(r?.farmer_comments),
      })}
      toRow={(v) => ({
        visited_at: v.visited_at ? new Date(String(v.visited_at)).toISOString() : null,
        growth_stage: txt(v.growth_stage),
        vigour: num(v.vigour),
        plant_stand: num(v.plant_stand),
        plant_height_cm: num(v.plant_height_cm),
        pest_pct: num(v.pest_pct),
        disease_pct: num(v.disease_pct),
        lat: num(v.lat),
        lng: num(v.lng),
        problems: txt(v.problems),
        action_agreed: txt(v.action_agreed),
        farmer_comments: txt(v.farmer_comments),
      })}
    />
  );
}

/* I. Expenses: direct expenses plus every cost entered elsewhere, counted once. */
export function ExpensesSection({ plot, active }: SectionProps) {
  const { t, f, o } = useT();
  const day = useDay();
  const money = useMoney();
  const blocks = useBlocks(plot.id!);
  const costs = useQuery({
    queryKey: ["demo-sub", "costs", plot.id],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_costs").select("*").eq("plot_id", plot.id!).order("on_date");
      if (error) throw error;
      return data as Row[];
    },
  });
  const total = (costs.data ?? []).reduce((s, c) => s + Number(c.amount_tzs ?? 0), 0);
  const fields: FieldSpec[] = [
    { name: "spent_on", type: "date", label: f("date"), required: true, span: "third" },
    { name: "category", type: "select", label: f("expenseCategory"), options: opts(t, "expenseCategory"), required: true, span: "third" },
    { name: "amount_tzs", type: "number", label: f("amountTzs"), required: true, span: "third" },
    { name: "description", type: "text", label: f("description"), required: true, span: "half" },
    { name: "block_id", type: "select", label: f("block"), options: (blocks.data ?? []).map((b) => ({ value: b.id, label: `${b.code} ${b.name}` })), allowNone: t("demo.allBlocks"), span: "third" },
    { name: "receipt_ref", type: "text", label: f("receiptRef"), span: "third" },
  ];
  return (
    <div className="space-y-6">
      <SubRecords
        plotId={plot.id!}
        table="demo_plot_expenses"
        order="spent_on"
        title={t("demo.sections.expenses")}
        description={t("demo.hints.separateMoney")}
        canAdd={active}
        canChange={active}
        columns={[
          { key: "spent_on", label: f("date"), render: (r) => day(str(r.spent_on)) },
          { key: "category", label: f("expenseCategory"), render: (r) => o("expenseCategory", r.category) },
          { key: "description", label: f("description") },
          { key: "block_id", label: f("block"), render: (r) => (r.block_id ? blockLabel(blocks.data, r.block_id) : t("demo.allBlocks")) },
          { key: "receipt_ref", label: f("receiptRef") },
          { key: "amount_tzs", label: f("amountTzs"), numeric: true, render: (r) => money(r.amount_tzs as number) },
        ]}
        fields={fields}
        bounds={{ amount_tzs: [0.01, 1e12] }}
        toValues={(r) => ({
          spent_on: str(r?.spent_on),
          category: str(r?.category),
          amount_tzs: str(r?.amount_tzs),
          description: str(r?.description),
          block_id: str(r?.block_id),
          receipt_ref: str(r?.receipt_ref),
        })}
        toRow={(v) => ({
          spent_on: txt(v.spent_on),
          category: txt(v.category),
          amount_tzs: num(v.amount_tzs),
          description: txt(v.description),
          block_id: txt(v.block_id),
          receipt_ref: txt(v.receipt_ref),
        })}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("demo.sections.allCosts")}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {costs.isPending ? (
            <Skeleton className="h-20 w-full" />
          ) : !costs.data?.length ? (
            <p className="text-sm text-muted-foreground">{t("demo.noCosts")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{f("date")}</TableHead>
                  <TableHead>{f("source")}</TableHead>
                  <TableHead>{f("expenseCategory")}</TableHead>
                  <TableHead>{f("description")}</TableHead>
                  <TableHead className="text-right">{f("amountTzs")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {costs.data.map((c) => (
                  <TableRow key={`${str(c.source)}-${str(c.source_id)}`}>
                    <TableCell>{day(str(c.on_date))}</TableCell>
                    <TableCell>{t(`demo.costSource.${str(c.source)}`)}</TableCell>
                    <TableCell>{o("expenseCategory", c.category)}</TableCell>
                    <TableCell>{str(c.description)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.amount_tzs as number)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={4} className="font-medium">
                    {t("demo.totalCost")}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{money(total)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* J. Harvest per block */
export function HarvestSection({ plot, active, editable }: SectionProps) {
  const { t, f } = useT();
  const day = useDay();
  const money = useMoney();
  const fmt = useNum();
  const blocks = useBlocks(plot.id!);
  const fields: FieldSpec[] = [
    { name: "block_id", type: "select", label: f("block"), options: (blocks.data ?? []).map((b) => ({ value: b.id, label: `${b.code} ${b.name}` })), required: true, span: "third" },
    { name: "harvested_on", type: "date", label: f("harvestedOn"), required: true, span: "third" },
    { name: "area_m2", type: "number", label: f("harvestArea"), span: "third", hint: t("demo.hints.harvestArea") },
    { name: "fresh_kg", type: "number", label: f("freshKg"), required: true, span: "third" },
    { name: "marketable_kg", type: "number", label: f("marketableKg"), span: "third" },
    { name: "moisture_pct", type: "number", label: f("moisture"), span: "third" },
    { name: "grade", type: "text", label: f("grade"), span: "third" },
    { name: "price_tzs_per_kg", type: "number", label: f("pricePerKg"), span: "third" },
    { name: "notes", type: "textarea", label: f("notes"), span: "full", rows: 2 },
  ];
  return (
    <div className="space-y-6">
      <SubRecords
        plotId={plot.id!}
        table="demo_plot_harvests"
        order="harvested_on"
        title={t("demo.sections.harvest")}
        canAdd={active}
        canChange={active}
        columns={[
          { key: "block_id", label: f("block"), render: (r) => blockLabel(blocks.data, r.block_id) },
          { key: "harvested_on", label: f("harvestedOn"), render: (r) => day(str(r.harvested_on)) },
          { key: "fresh_kg", label: f("freshKg"), numeric: true, render: (r) => fmt(r.fresh_kg, 2) },
          { key: "marketable_kg", label: f("marketableKg"), numeric: true, render: (r) => fmt(r.marketable_kg, 2) },
          { key: "moisture_pct", label: f("moisture"), numeric: true, render: (r) => (r.moisture_pct === null ? "-" : `${fmt(r.moisture_pct)}%`) },
          { key: "grade", label: f("grade") },
          { key: "price_tzs_per_kg", label: f("pricePerKg"), numeric: true, render: (r) => money(r.price_tzs_per_kg as number) || "-" },
        ]}
        fields={fields}
        bounds={{ area_m2: [0.01, 1e9], fresh_kg: [0, 1e9], marketable_kg: [0, 1e9], moisture_pct: [0, 100], price_tzs_per_kg: [0, 1e9] }}
        toValues={(r) => ({
          block_id: str(r?.block_id),
          harvested_on: str(r?.harvested_on),
          area_m2: str(r?.area_m2),
          fresh_kg: str(r?.fresh_kg),
          marketable_kg: str(r?.marketable_kg),
          moisture_pct: str(r?.moisture_pct),
          grade: str(r?.grade),
          price_tzs_per_kg: str(r?.price_tzs_per_kg),
          notes: str(r?.notes),
        })}
        toRow={(v) => ({
          block_id: txt(v.block_id),
          harvested_on: txt(v.harvested_on),
          area_m2: num(v.area_m2),
          fresh_kg: num(v.fresh_kg),
          marketable_kg: num(v.marketable_kg),
          moisture_pct: num(v.moisture_pct),
          grade: txt(v.grade),
          price_tzs_per_kg: num(v.price_tzs_per_kg),
          notes: txt(v.notes),
        })}
      />
      <PlotSection
        plotId={plot.id!}
        title={t("demo.sections.harvestComments")}
        canEdit={active && editable}
        items={[
          { label: f("harvestFarmerComments"), value: plot.harvest_farmer_comments, wide: true },
          { label: f("harvestOfficerComments"), value: plot.harvest_officer_comments, wide: true },
        ]}
        fields={[
          { name: "harvest_farmer_comments", type: "textarea", label: f("harvestFarmerComments"), span: "full", rows: 3 },
          { name: "harvest_officer_comments", type: "textarea", label: f("harvestOfficerComments"), span: "full", rows: 3 },
        ]}
        values={{ harvest_farmer_comments: str(plot.harvest_farmer_comments), harvest_officer_comments: str(plot.harvest_officer_comments) }}
        toRow={(v) => ({ harvest_farmer_comments: txt(v.harvest_farmer_comments), harvest_officer_comments: txt(v.harvest_officer_comments) })}
      />
    </div>
  );
}

/* K. Field day and training */
export function FieldDaySection({ plot, active }: SectionProps) {
  const { t, f } = useT();
  const day = useDay();
  const fields: FieldSpec[] = [
    { name: "held_on", type: "date", label: f("heldOn"), required: true, span: "third" },
    { name: "partners", type: "multi", label: f("partners"), options: opts(t, "partners"), span: "half" },
    { name: "partner_other", type: "text", label: f("partnerOther"), span: "third" },
    { name: "men", type: "number", integer: true, label: f("men"), required: true, span: "third" },
    { name: "women", type: "number", integer: true, label: f("women"), required: true, span: "third" },
    { name: "youth", type: "number", integer: true, label: f("youth"), span: "third", hint: t("demo.hints.youth") },
    { name: "topics", type: "textarea", label: f("topics"), span: "full", rows: 2 },
    { name: "order_buyer", type: "text", label: f("orderBuyer"), span: "half" },
    { name: "order_product", type: "text", label: f("orderProduct"), span: "half" },
    { name: "order_qty", type: "text", label: f("orderQty"), span: "third" },
    { name: "order_ref", type: "text", label: f("orderRef"), span: "third" },
    { name: "feedback", type: "textarea", label: f("feedback"), span: "full", rows: 2 },
  ];
  return (
    <SubRecords
      plotId={plot.id!}
      table="demo_plot_field_days"
      order="held_on"
      title={t("demo.sections.fieldDay")}
      canAdd={active}
      canChange={active}
      columns={[
        { key: "held_on", label: f("heldOn"), render: (r) => day(str(r.held_on)) },
        { key: "men", label: f("attendance"), render: (r) => t("demo.attendance", { men: Number(r.men), women: Number(r.women), youth: Number(r.youth), total: Number(r.total) }) },
        { key: "topics", label: f("topics") },
        { key: "order_buyer", label: f("orders"), render: (r) => [str(r.order_buyer), str(r.order_product), str(r.order_qty)].filter(Boolean).join(" · ") || "-" },
      ]}
      fields={fields}
      bounds={{ men: [0, 100000], women: [0, 100000], youth: [0, 100000] }}
      toValues={(r) => ({
        held_on: str(r?.held_on),
        partners: (r?.partners as string[] | undefined) ?? [],
        partner_other: str(r?.partner_other),
        men: str(r?.men ?? 0),
        women: str(r?.women ?? 0),
        youth: str(r?.youth ?? 0),
        topics: str(r?.topics),
        order_buyer: str(r?.order_buyer),
        order_product: str(r?.order_product),
        order_qty: str(r?.order_qty),
        order_ref: str(r?.order_ref),
        feedback: str(r?.feedback),
      })}
      toRow={(v) => ({
        held_on: txt(v.held_on),
        partners: list(v.partners),
        partner_other: list(v.partners).includes("other") ? txt(v.partner_other) : null,
        men: num(v.men) ?? 0,
        women: num(v.women) ?? 0,
        youth: num(v.youth) ?? 0,
        topics: txt(v.topics),
        order_buyer: txt(v.order_buyer),
        order_product: txt(v.order_product),
        order_qty: txt(v.order_qty),
        order_ref: txt(v.order_ref),
        feedback: txt(v.feedback),
      })}
    />
  );
}

/* L. Results per block and the conclusion */
export function ResultsSection({ plot, active, editable }: SectionProps) {
  const { t, f, o } = useT();
  const money = useMoney();
  const fmt = useNum();
  const results = useQuery({
    queryKey: ["demo-sub", "results", plot.id],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_block_results").select("*").eq("plot_id", plot.id!).order("sort").order("code");
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("demo.sections.blockResults")}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {results.isPending ? (
            <Skeleton className="h-20 w-full" />
          ) : results.isError ? (
            <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{results.error.message}</p>
          ) : !results.data.length ? (
            <p className="text-sm text-muted-foreground">{t("demo.noBlocks")}</p>
          ) : (
            <BlockResultsTable rows={results.data} f={f} o={o} money={money} fmt={fmt} />
          )}
          <p className="mt-3 text-xs text-muted-foreground">{t("demo.hints.results")}</p>
        </CardContent>
      </Card>
      <PlotSection
        plotId={plot.id!}
        title={t("demo.sections.conclusion")}
        canEdit={active && editable}
        items={[
          { label: f("farmerFeedback"), value: plot.farmer_feedback, wide: true },
          { label: f("conclusion"), value: plot.conclusion, wide: true },
          { label: f("recommendation"), value: plot.recommendation, wide: true },
        ]}
        fields={[
          { name: "farmer_feedback", type: "textarea", label: f("farmerFeedback"), span: "full", rows: 3 },
          { name: "conclusion", type: "textarea", label: f("conclusion"), span: "full", rows: 3 },
          { name: "recommendation", type: "textarea", label: f("recommendation"), span: "full", rows: 3 },
        ]}
        values={{ farmer_feedback: str(plot.farmer_feedback), conclusion: str(plot.conclusion), recommendation: str(plot.recommendation) }}
        toRow={(v) => ({ farmer_feedback: txt(v.farmer_feedback), conclusion: txt(v.conclusion), recommendation: txt(v.recommendation) })}
      />
    </div>
  );
}

export function BlockResultsTable({
  rows,
  f,
  o,
  money,
  fmt,
}: {
  rows: Row[];
  f: (k: string) => string;
  o: (g: keyof typeof DEMO, v: unknown) => string;
  money: (v: number | string | null | undefined) => string;
  fmt: (v: unknown, digits?: number) => string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{f("block")}</TableHead>
          <TableHead className="text-right">{f("yieldKg")}</TableHead>
          <TableHead className="text-right">{f("yieldAcre")}</TableHead>
          <TableHead className="text-right">{f("yieldHa")}</TableHead>
          <TableHead className="text-right">{f("yieldChange")}</TableHead>
          <TableHead className="text-right">{f("totalCost")}</TableHead>
          <TableHead className="text-right">{f("costAcre")}</TableHead>
          <TableHead className="text-right">{f("revenue")}</TableHead>
          <TableHead className="text-right">{f("grossMargin")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={str(r.block_id)}>
            <TableCell>
              {str(r.code)} {str(r.name)} <span className="text-xs text-muted-foreground">({o("blockKind", r.kind)})</span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{fmt(r.yield_kg, 1)}</TableCell>
            <TableCell className="text-right tabular-nums">{fmt(r.yield_kg_per_acre, 1)}</TableCell>
            <TableCell className="text-right tabular-nums">{fmt(r.yield_kg_per_ha, 1)}</TableCell>
            <TableCell className="text-right tabular-nums">{r.yield_change_pct === null || r.yield_change_pct === undefined ? "-" : `${Number(r.yield_change_pct) > 0 ? "+" : ""}${fmt(r.yield_change_pct, 1)}%`}</TableCell>
            <TableCell className="text-right tabular-nums">{money(r.cost_tzs as number)}</TableCell>
            <TableCell className="text-right tabular-nums">{money(r.cost_per_acre_tzs as number)}</TableCell>
            <TableCell className="text-right tabular-nums">{money(r.revenue_tzs as number)}</TableCell>
            <TableCell className={Number(r.gross_margin_tzs) < 0 ? "text-right text-danger tabular-nums" : "text-right tabular-nums"}>{money(r.gross_margin_tzs as number)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export type { SectionProps, FormValues };
