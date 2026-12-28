"use client";

import { useEffect, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Copy, ListOrdered, Pencil, Plus, Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared/status-badge";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";
import { PROGRAMME_NUTRIENTS, type ProgrammeNutrient, type StepMethod } from "@/lib/soil/programme";
import { useParameterName, useSoilParameters } from "./soil-data";

const STAGES = ["pre_planting", "planting", "top_dressing", "pre_flowering", "early_flowering", "flowering_fruiting", "scouting", "harvest"] as const;
const METHODS: StepMethod[] = ["fixed", "fill_gap", "share_of_gap", "share_of_requirement", "none"];
const NONE = "__none__";

type Req = { nutrient: ProgrammeNutrient; per_t_yield: string; constant: string; soil_parameter: string; soil_factor: string };
type Step = {
  key: string;
  stage: string;
  timing: string;
  dap_from: string;
  dap_to: string;
  product_id: string;
  method: StepMethod;
  nutrient: string;
  share: string;
  fixed_rate: string;
  decimals: string;
  calc_order: string;
  in_balance: boolean;
  how_to_apply: string;
};
type Values = { id: string | null; crop: string; name: string; yield_goal: string; soil_volume: string; notes: string; is_active: boolean; reqs: Req[]; steps: Step[] };

const s = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
let seq = 0;
const newKey = () => `s${++seq}`;

const emptyStep = (): Step => ({
  key: newKey(),
  stage: "planting",
  timing: "",
  dap_from: "",
  dap_to: "",
  product_id: "",
  method: "fixed",
  nutrient: "",
  share: "",
  fixed_rate: "",
  decimals: "0",
  calc_order: "0",
  in_balance: true,
  how_to_apply: "",
});

function useProgrammes() {
  return useQuery({
    queryKey: ["programmes", "admin"],
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("crop_programmes")
        .select("*, programme_steps(count)")
        .is("deleted_at", null)
        .order("crop")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function useLibraryProducts() {
  return useQuery({
    queryKey: ["fertilizer-products", "library"],
    queryFn: async () => {
      const { data, error } = await createClient().from("fertilizer_products").select("id, name, confirm_status").is("deleted_at", null).order("name");
      if (error) throw error;
      return data;
    },
  });
}

async function loadValues(id: string, copy: boolean): Promise<Values> {
  const db = createClient();
  const [{ data: p, error }, { data: reqs }, { data: steps }] = await Promise.all([
    db.from("crop_programmes").select("*").eq("id", id).single(),
    db.from("programme_requirements").select("*").eq("programme_id", id),
    db.from("programme_steps").select("*").eq("programme_id", id).order("position"),
  ]);
  if (error) throw error;
  const byNutrient = new Map((reqs ?? []).map((r) => [r.nutrient, r]));
  return {
    id: copy ? null : p.id,
    crop: copy ? "" : p.crop,
    name: copy ? `${p.name} (copy)` : p.name,
    yield_goal: s(p.yield_goal_t_acre),
    soil_volume: s(p.soil_volume_m3_acre),
    notes: p.notes ?? "",
    is_active: p.is_active,
    reqs: PROGRAMME_NUTRIENTS.map((n) => {
      const r = byNutrient.get(n);
      return { nutrient: n, per_t_yield: s(r?.per_t_yield), constant: s(r?.constant), soil_parameter: r?.soil_parameter ?? "", soil_factor: r ? s(r.soil_factor) : "1" };
    }),
    steps: (steps ?? []).map((x) => ({
      key: newKey(),
      stage: x.stage,
      timing: x.timing ?? "",
      dap_from: s(x.dap_from),
      dap_to: s(x.dap_to),
      product_id: x.product_id ?? "",
      method: x.method as StepMethod,
      nutrient: x.nutrient ?? "",
      share: s(x.share),
      fixed_rate: s(x.fixed_rate),
      decimals: s(x.decimals),
      calc_order: s(x.calc_order),
      in_balance: x.in_balance,
      how_to_apply: x.how_to_apply ?? "",
    })),
  };
}

const blank = (): Values => ({
  id: null,
  crop: "",
  name: "",
  yield_goal: "",
  soil_volume: "735",
  notes: "",
  is_active: true,
  reqs: PROGRAMME_NUTRIENTS.map((n) => ({ nutrient: n, per_t_yield: "", constant: "", soil_parameter: "", soil_factor: "1" })),
  steps: [],
});

/** Fertilizer programmes: what each crop needs per tonne and the steps that supply it. */
export function ProgrammesTab() {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const canCreate = useCan("crop_requirements", "create");
  const canEdit = useCan("crop_requirements", "edit");
  const programmes = useProgrammes();
  const [editor, setEditor] = useState<{ open: boolean; id: string | null; copy: boolean }>({ open: false, id: null, copy: false });

  return (
    <div className="space-y-4">
      {canCreate ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditor({ open: true, id: null, copy: false })}>
            <Plus aria-hidden />
            {t("programmes.add")}
          </Button>
        </div>
      ) : null}
      {programmes.isError ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{programmes.error.message}</p> : null}
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("programmes.fields.name")}</TableHead>
              <TableHead>{t("soil.fields.crop")}</TableHead>
              <TableHead className="text-right">{t("programmes.fields.yieldGoal")}</TableHead>
              <TableHead className="text-right">{t("programmes.fields.steps")}</TableHead>
              <TableHead>{t("programmes.fields.status")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("common.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {programmes.isPending
              ? Array.from({ length: 3 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              : null}
            {programmes.data?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                  {t("programmes.empty")}
                </TableCell>
              </TableRow>
            ) : null}
            {(programmes.data ?? []).map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{cropName(p.crop)}</TableCell>
                <TableCell className="text-right tabular-nums">{format.number(p.yield_goal_t_acre, { maximumFractionDigits: 3 })}</TableCell>
                <TableCell className="text-right tabular-nums">{(p.programme_steps as unknown as { count: number }[])[0]?.count ?? 0}</TableCell>
                <TableCell>
                  <StatusBadge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? t("programmes.active") : t("programmes.inactive")}</StatusBadge>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {canEdit ? (
                    <Button variant="ghost" size="icon" aria-label={t("common.edit")} onClick={() => setEditor({ open: true, id: p.id, copy: false })}>
                      <Pencil aria-hidden />
                    </Button>
                  ) : null}
                  {canCreate ? (
                    <Button variant="ghost" size="icon" aria-label={t("programmes.copy")} onClick={() => setEditor({ open: true, id: p.id, copy: true })}>
                      <Copy aria-hidden />
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <ProgrammeEditor {...editor} onOpenChange={(o) => setEditor((e) => ({ ...e, open: o }))} />
    </div>
  );
}

function ProgrammeEditor({ open, id, copy, onOpenChange }: { open: boolean; id: string | null; copy: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const crops = useCrops();
  const products = useLibraryProducts();
  const parameters = useSoilParameters();
  const paramName = useParameterName();
  const [v, setV] = useState<Values>(blank);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the editor each time it opens
    setError(null);
    if (!id) {
      setV(blank());
      return;
    }
    setLoading(true);
    loadValues(id, copy)
      .then(setV)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [open, id, copy]);

  const set = <K extends keyof Values>(k: K, value: Values[K]) => setV((x) => ({ ...x, [k]: value }));
  const setReq = (i: number, patch: Partial<Req>) => setV((x) => ({ ...x, reqs: x.reqs.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const setStep = (i: number, patch: Partial<Step>) => setV((x) => ({ ...x, steps: x.steps.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const move = (i: number, d: -1 | 1) =>
    setV((x) => {
      const steps = [...x.steps];
      const j = i + d;
      if (j < 0 || j >= steps.length) return x;
      [steps[i], steps[j]] = [steps[j], steps[i]];
      return { ...x, steps };
    });

  const validate = (): string | null => {
    if (!v.crop) return t("programmes.errors.crop");
    if (v.name.trim().length < 2) return t("programmes.errors.name");
    const y = num(v.yield_goal);
    if (y === null || !Number.isFinite(y) || y <= 0) return t("programmes.errors.yield");
    const vol = num(v.soil_volume);
    if (vol !== null && (!Number.isFinite(vol) || vol <= 0)) return t("programmes.errors.volume");
    for (const r of v.reqs) for (const x of [r.per_t_yield, r.constant, r.soil_factor]) if (x.trim() && !Number.isFinite(num(x))) return t("programmes.errors.number");
    for (const [i, st] of v.steps.entries()) {
      const n = i + 1;
      for (const x of [st.dap_from, st.dap_to, st.share, st.fixed_rate, st.calc_order]) if (x.trim() && !Number.isFinite(num(x))) return t("programmes.errors.stepNumber", { n });
      if (st.method === "fixed" && (!st.product_id || num(st.fixed_rate) === null)) return t("programmes.errors.fixed", { n });
      if (st.method !== "fixed" && st.method !== "none" && (!st.product_id || !st.nutrient)) return t("programmes.errors.gap", { n });
      const share = num(st.share);
      if ((st.method === "share_of_gap" || st.method === "share_of_requirement") && (share === null || share <= 0 || share > 1)) return t("programmes.errors.share", { n });
      const a = num(st.dap_from);
      const b = num(st.dap_to);
      if (a !== null && b !== null && a > b) return t("programmes.errors.dap", { n });
    }
    return null;
  };

  const save = () => {
    const problem = validate();
    if (problem) return setError(problem);
    setError(null);
    startTransition(async () => {
      const programme = {
        id: v.id,
        crop: v.crop,
        name: v.name.trim(),
        yield_goal_t_acre: num(v.yield_goal),
        soil_volume_m3_acre: num(v.soil_volume) ?? 735,
        notes: v.notes.trim(),
        is_active: v.is_active,
      };
      const reqs = v.reqs
        .filter((r) => r.per_t_yield.trim() || r.constant.trim())
        .map((r) => ({ nutrient: r.nutrient, per_t_yield: num(r.per_t_yield) ?? 0, constant: num(r.constant) ?? 0, soil_parameter: r.soil_parameter || null, soil_factor: num(r.soil_factor) ?? 1 }));
      const steps = v.steps.map((st) => {
        const uses = st.method !== "none";
        const gap = uses && st.method !== "fixed";
        const share = st.method === "share_of_gap" || st.method === "share_of_requirement";
        return {
          stage: st.stage,
          timing: st.timing.trim(),
          dap_from: num(st.dap_from),
          dap_to: num(st.dap_to),
          product_id: uses ? st.product_id || null : null,
          method: st.method,
          nutrient: gap ? st.nutrient : null,
          share: share ? num(st.share) : null,
          fixed_rate: st.method === "fixed" ? num(st.fixed_rate) : null,
          decimals: num(st.decimals) ?? 0,
          calc_order: num(st.calc_order) ?? 0,
          in_balance: st.in_balance,
          how_to_apply: st.how_to_apply.trim(),
        };
      });
      const { error: e } = await createClient().rpc("save_crop_programme", {
        p_programme: programme as unknown as Json,
        p_requirements: reqs as unknown as Json,
        p_steps: steps as unknown as Json,
      });
      if (e) return void setError(e.message);
      toast.success(t("programmes.saved"));
      await queryClient.invalidateQueries({ queryKey: ["programmes"] });
      await queryClient.invalidateQueries({ queryKey: ["soil-report"] });
      onOpenChange(false);
    });
  };

  const numericParams = (parameters.data ?? []).filter((p) => p.kind === "numeric");
  const nutrientLabel = (n: string) => t(`recs.nutrients.${n as "n"}`);

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,80rem)]" onInteractOutside={(e) => e.preventDefault()}>
        <SheetHeader className="border-b p-6">
          <SheetTitle>{v.id ? t("programmes.editTitle") : t("programmes.add")}</SheetTitle>
          <SheetDescription>{t("programmes.description")}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          {loading ? (
            <div className="space-y-4 p-6">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <form
              id="programme-form"
              noValidate
              className="space-y-6 p-6"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pg_crop">{t("soil.fields.crop")} *</FieldLabel>
                  <Select value={v.crop || undefined} onValueChange={(x) => set("crop", x)}>
                    <SelectTrigger id="pg_crop" className="w-full">
                      <SelectValue placeholder={t("programmes.pickCrop")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(crops.data ?? []).map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="pg_name">{t("programmes.fields.name")} *</FieldLabel>
                  <Input id="pg_name" maxLength={120} value={v.name} onChange={(e) => set("name", e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pg_yield">{t("programmes.fields.yieldGoal")} *</FieldLabel>
                  <Input id="pg_yield" inputMode="decimal" value={v.yield_goal} onChange={(e) => set("yield_goal", e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pg_volume">{t("soilReport.fields.soilVolume")}</FieldLabel>
                  <Input id="pg_volume" inputMode="decimal" value={v.soil_volume} onChange={(e) => set("soil_volume", e.target.value)} />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="pg_notes">{t("programmes.fields.notes")}</FieldLabel>
                  <Textarea id="pg_notes" rows={2} maxLength={2000} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
                </Field>
                <Field orientation="horizontal">
                  <Switch id="pg_active" checked={v.is_active} onCheckedChange={(c) => set("is_active", c)} />
                  <FieldLabel htmlFor="pg_active">{t("programmes.active")}</FieldLabel>
                </Field>
              </FieldGroup>

              <FieldSet>
                <FieldLegend>{t("programmes.requirements")}</FieldLegend>
                <FieldDescription>{t("programmes.requirementsHint")}</FieldDescription>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("soilReport.cols.nutrient")}</TableHead>
                        <TableHead>{t("programmes.fields.perTonne")}</TableHead>
                        <TableHead>{t("programmes.fields.constant")}</TableHead>
                        <TableHead>{t("programmes.fields.soilParameter")}</TableHead>
                        <TableHead>{t("programmes.fields.soilFactor")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {v.reqs.map((r, i) => (
                        <TableRow key={r.nutrient}>
                          <TableCell className="font-medium">{nutrientLabel(r.nutrient)}</TableCell>
                          <TableCell>
                            <Input className="w-24" inputMode="decimal" aria-label={`${nutrientLabel(r.nutrient)} ${t("programmes.fields.perTonne")}`} value={r.per_t_yield} onChange={(e) => setReq(i, { per_t_yield: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Input className="w-24" inputMode="decimal" aria-label={`${nutrientLabel(r.nutrient)} ${t("programmes.fields.constant")}`} value={r.constant} onChange={(e) => setReq(i, { constant: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Select value={r.soil_parameter || NONE} onValueChange={(x) => setReq(i, { soil_parameter: x === NONE ? "" : x })}>
                              <SelectTrigger className="w-48" aria-label={`${nutrientLabel(r.nutrient)} ${t("programmes.fields.soilParameter")}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE}>-</SelectItem>
                                {numericParams.map((p) => (
                                  <SelectItem key={p.code} value={p.code}>
                                    {paramName(p)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input className="w-20" inputMode="decimal" aria-label={`${nutrientLabel(r.nutrient)} ${t("programmes.fields.soilFactor")}`} value={r.soil_factor} onChange={(e) => setReq(i, { soil_factor: e.target.value })} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </FieldSet>

              <FieldSet>
                <FieldLegend>{t("programmes.steps")}</FieldLegend>
                <FieldDescription>{t("programmes.stepsHint")}</FieldDescription>
                {v.steps.length === 0 ? <p className="text-sm text-muted-foreground">{t("programmes.noSteps")}</p> : null}
                <div className="space-y-3">
                  {v.steps.map((st, i) => {
                    const gap = st.method !== "fixed" && st.method !== "none";
                    const share = st.method === "share_of_gap" || st.method === "share_of_requirement";
                    return (
                      <div key={st.key} className="space-y-3 rounded-lg border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{t("programmes.stepN", { n: i + 1 })}</span>
                          <div className="flex gap-1">
                            <Button type="button" variant="ghost" size="icon" disabled={i === 0} aria-label={t("programmes.moveUp")} onClick={() => move(i, -1)}>
                              <ArrowUp aria-hidden />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" disabled={i === v.steps.length - 1} aria-label={t("programmes.moveDown")} onClick={() => move(i, 1)}>
                              <ArrowDown aria-hidden />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" aria-label={t("programmes.removeStep")} onClick={() => set("steps", v.steps.filter((_, j) => j !== i))}>
                              <Trash2 aria-hidden />
                            </Button>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <Field>
                            <FieldLabel>{t("soilReport.cols.stage")}</FieldLabel>
                            <Select value={st.stage} onValueChange={(x) => setStep(i, { stage: x })}>
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {STAGES.map((x) => (
                                  <SelectItem key={x} value={x}>
                                    {t(`soilReport.stages.${x}`)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                          <Field className="lg:col-span-3">
                            <FieldLabel>{t("soilReport.cols.timing")}</FieldLabel>
                            <Input maxLength={120} value={st.timing} onChange={(e) => setStep(i, { timing: e.target.value })} />
                          </Field>
                          <Field>
                            <FieldLabel>{t("programmes.fields.dapFrom")}</FieldLabel>
                            <Input inputMode="numeric" value={st.dap_from} onChange={(e) => setStep(i, { dap_from: e.target.value })} />
                          </Field>
                          <Field>
                            <FieldLabel>{t("programmes.fields.dapTo")}</FieldLabel>
                            <Input inputMode="numeric" value={st.dap_to} onChange={(e) => setStep(i, { dap_to: e.target.value })} />
                          </Field>
                          <Field className="lg:col-span-2">
                            <FieldLabel>{t("programmes.fields.method")}</FieldLabel>
                            <Select value={st.method} onValueChange={(x) => setStep(i, { method: x as StepMethod })}>
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {METHODS.map((m) => (
                                  <SelectItem key={m} value={m}>
                                    {t(`programmes.methods.${m}`)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                          {st.method !== "none" ? (
                            <Field className="sm:col-span-2">
                              <FieldLabel>{t("soilReport.cols.product")}</FieldLabel>
                              <Select value={st.product_id || undefined} onValueChange={(x) => setStep(i, { product_id: x })}>
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder={t("programmes.pickProduct")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {(products.data ?? []).map((p) => (
                                    <SelectItem key={p.id} value={p.id}>
                                      {p.name}
                                      {p.confirm_status !== "confirmed" ? ` (${t(`products.confirm.${p.confirm_status as "confirm"}`)})` : ""}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </Field>
                          ) : null}
                          {st.method === "fixed" ? (
                            <Field>
                              <FieldLabel>{t("soilReport.cols.rate")}</FieldLabel>
                              <Input inputMode="decimal" value={st.fixed_rate} onChange={(e) => setStep(i, { fixed_rate: e.target.value })} />
                            </Field>
                          ) : null}
                          {gap ? (
                            <Field>
                              <FieldLabel>{t("soilReport.cols.nutrient")}</FieldLabel>
                              <Select value={st.nutrient || undefined} onValueChange={(x) => setStep(i, { nutrient: x })}>
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="-" />
                                </SelectTrigger>
                                <SelectContent>
                                  {PROGRAMME_NUTRIENTS.map((n) => (
                                    <SelectItem key={n} value={n}>
                                      {nutrientLabel(n)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </Field>
                          ) : null}
                          {share ? (
                            <Field>
                              <FieldLabel>{t("programmes.fields.share")}</FieldLabel>
                              <Input inputMode="decimal" placeholder="0.5" value={st.share} onChange={(e) => setStep(i, { share: e.target.value })} />
                            </Field>
                          ) : null}
                          {gap ? (
                            <Field>
                              <FieldLabel>{t("programmes.fields.calcOrder")}</FieldLabel>
                              <Input inputMode="numeric" value={st.calc_order} onChange={(e) => setStep(i, { calc_order: e.target.value })} />
                            </Field>
                          ) : null}
                          {st.method !== "none" ? (
                            <Field>
                              <FieldLabel>{t("programmes.fields.decimals")}</FieldLabel>
                              <Select value={st.decimals || "0"} onValueChange={(x) => setStep(i, { decimals: x })}>
                                <SelectTrigger className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {["0", "1", "2"].map((d) => (
                                    <SelectItem key={d} value={d}>
                                      {d}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </Field>
                          ) : null}
                          {st.method !== "none" ? (
                            <Field orientation="horizontal" className="self-end">
                              <Switch id={`pg_bal_${st.key}`} checked={st.in_balance} onCheckedChange={(c) => setStep(i, { in_balance: c })} />
                              <FieldLabel htmlFor={`pg_bal_${st.key}`}>{t("programmes.fields.inBalance")}</FieldLabel>
                            </Field>
                          ) : null}
                          <Field className="sm:col-span-2 lg:col-span-4">
                            <FieldLabel>{t("soilReport.cols.howToApply")}</FieldLabel>
                            <Textarea rows={2} maxLength={600} value={st.how_to_apply} onChange={(e) => setStep(i, { how_to_apply: e.target.value })} />
                          </Field>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Button type="button" variant="outline" className="self-start" onClick={() => set("steps", [...v.steps, emptyStep()])}>
                  <ListOrdered aria-hidden />
                  {t("programmes.addStep")}
                </Button>
              </FieldSet>
              <p className="text-xs text-muted-foreground" lang={locale}>
                {t("programmes.valuesNote")}
              </p>
            </form>
          )}
        </ScrollArea>
        {error ? <p className="mx-6 mb-2 rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p> : null}
        <SheetFooter className="flex-row justify-end border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="programme-form" disabled={pending || loading}>
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
