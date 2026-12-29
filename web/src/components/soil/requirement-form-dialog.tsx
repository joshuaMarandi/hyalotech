"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { useParameterName, useSoilParameters } from "./soil-data";

export const PARAMETER_CATEGORIES = ["macronutrient", "micronutrient", "soil_property"] as const;

type Row = { key: string; id: string | null; parameter_code: string; unit: string; min: string; max: string; notes: string };
const blank = (): Row => ({ key: crypto.randomUUID(), id: null, parameter_code: "", unit: "", min: "", max: "", notes: "" });
export const YIELD_UNITS = ["kg", "tonnes", "bags"] as const;
type Targets = { minDays: string; maxDays: string; yieldTarget: string; yieldUnit: (typeof YIELD_UNITS)[number] };
const noTargets = (): Targets => ({ minDays: "", maxDays: "", yieldTarget: "", yieldUnit: "kg" });
const num = (v: string) => (v.trim() === "" ? null : Number(v.trim().replace(",", ".")));

/**
 * Crop requirements: one row per parameter with Unit, Min, Max and Notes.
 * Opened for a crop it lists that crop's rows; "Add parameter" adds a row.
 * Opened for one row (edit) it shows just that row.
 */
export function RequirementFormDialog({
  open,
  onOpenChange,
  crop: cropProp,
  rowId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  crop: string | null;
  /** Edit a single row */
  rowId?: string | null;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const crops = useCrops();
  const params = useSoilParameters();
  const name = useParameterName();
  const [crop, setCrop] = useState<string>(cropProp ?? "");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [targets, setTargets] = useState<Targets>(noTargets());
  const [targetsFor, setTargetsFor] = useState<string>("");
  const [removed, setRemoved] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect -- the dialog starts from the saved rows each time it opens */
    setCrop(cropProp ?? "");
    setRemoved([]);
    setErrors({});
    setRows([blank()]);
    setTargets(noTargets());
    setTargetsFor("");
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!cropProp && !rowId) return;
    setLoading(true);
    let q = createClient().from("crop_requirements").select("id, crop, parameter_code, unit, optimal_min, optimal_max, notes").not("parameter_code", "is", null);
    q = rowId ? q.eq("id", rowId) : q.eq("crop", cropProp!);
    void q.then(({ data }) => {
      setLoading(false);
      if (!data?.length) return;
      if (rowId) setCrop(data[0].crop);
      setRows(
        data.map((r) => ({
          key: r.id,
          id: r.id,
          parameter_code: r.parameter_code ?? "",
          unit: r.unit ?? "",
          min: r.optimal_min === null ? "" : String(r.optimal_min),
          max: r.optimal_max === null ? "" : String(r.optimal_max),
          notes: r.notes ?? "",
        })),
      );
    });
  }, [open, cropProp, rowId]);

  // The crop-level targets follow the chosen crop.
  useEffect(() => {
    if (!open || !crop || crop === targetsFor) return;
    let live = true;
    void createClient()
      .from("crop_targets")
      .select("duration_min_days, duration_max_days, yield_target, yield_unit")
      .eq("crop", crop)
      .maybeSingle()
      .then(({ data }) => {
        if (!live) return;
        setTargetsFor(crop);
        setTargets(
          data
            ? {
                minDays: data.duration_min_days === null ? "" : String(data.duration_min_days),
                maxDays: data.duration_max_days === null ? "" : String(data.duration_max_days),
                yieldTarget: data.yield_target === null ? "" : String(data.yield_target),
                yieldUnit: (YIELD_UNITS as readonly string[]).includes(data.yield_unit) ? (data.yield_unit as Targets["yieldUnit"]) : "kg",
              }
            : noTargets(),
        );
      });
    return () => {
      live = false;
    };
  }, [open, crop, targetsFor]);

  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const byCode = new Map((params.data ?? []).map((p) => [p.code, p]));

  const validate = () => {
    const out: Record<string, string> = {};
    if (!crop) out.crop = t("validation.required");
    const whole = (v: string) => v.trim() === "" || /^\d+$/.test(v.trim());
    const lo = num(targets.minDays);
    const hi = num(targets.maxDays);
    if (!whole(targets.minDays) || !whole(targets.maxDays) || (lo !== null && lo < 1) || (hi !== null && hi < 1)) out.duration = t("reqs.targets.wholeDays");
    else if (lo !== null && hi !== null && lo > hi) out.duration = t("reqs.targets.minAboveMax");
    const y = num(targets.yieldTarget);
    if (y !== null && (!Number.isFinite(y) || y <= 0)) out.yield = t("reqs.targets.positive");
    const seen = new Set<string>();
    for (const r of rows) {
      if (!r.parameter_code) {
        out[r.key] = t("reqs.multi.pickParameter");
        continue;
      }
      if (seen.has(r.parameter_code)) out[r.key] = t("reqs.multi.duplicate");
      seen.add(r.parameter_code);
      const lo = num(r.min);
      const hi = num(r.max);
      if (!r.unit.trim()) out[r.key] = t("reqs.simple.unitRequired");
      else if ((lo !== null && !Number.isFinite(lo)) || (hi !== null && !Number.isFinite(hi))) out[r.key] = t("validation.number");
      else if (lo === null && hi === null) out[r.key] = t("reqs.simple.minOrMax");
      else if (lo !== null && hi !== null && lo > hi) out[r.key] = t("reqs.simple.minAboveMax");
    }
    setErrors(out);
    return Object.keys(out).length === 0;
  };

  const save = () => {
    if (!validate()) return;
    startTransition(async () => {
      const db = createClient();
      const tg = await db.from("crop_targets").upsert({
        crop,
        duration_min_days: num(targets.minDays),
        duration_max_days: num(targets.maxDays),
        yield_target: num(targets.yieldTarget),
        yield_unit: targets.yieldUnit,
      });
      if (tg.error) return void toast.error(tg.error.message);
      if (removed.length) {
        const { error } = await db.from("crop_requirements").delete().in("id", removed);
        if (error) return void toast.error(error.message);
      }
      for (const r of rows) {
        const row = {
          crop,
          parameter_code: r.parameter_code,
          unit: r.unit.trim(),
          optimal_min: num(r.min),
          optimal_max: num(r.max),
          notes: r.notes.trim() || null,
        };
        const res = r.id ? await db.from("crop_requirements").update(row).eq("id", r.id) : await db.from("crop_requirements").insert(row);
        if (res.error) {
          setErrors((e) => ({ ...e, [r.key]: res.error!.message }));
          return void toast.error(res.error.message);
        }
      }
      toast.success(t("reqs.saved"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["crop-requirements"] });
      await queryClient.invalidateQueries({ queryKey: ["crop-targets"] });
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="flex max-h-[94svh] w-[96vw] flex-col gap-4 sm:max-w-[min(96vw,64rem)]" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{rowId ? t("reqs.simple.editTitle") : t("reqs.simple.title")}</DialogTitle>
          <DialogDescription>{t("reqs.simple.description")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-start gap-3">
            <Field data-invalid={Boolean(errors.crop)} className="min-w-48 flex-[2_1_14rem]">
              <FieldLabel htmlFor="req-crop">{t("soil.fields.crop")} *</FieldLabel>
              <Select value={crop || undefined} onValueChange={setCrop} disabled={Boolean(cropProp) || Boolean(rowId)}>
                <SelectTrigger id="req-crop" className="w-full" aria-invalid={Boolean(errors.crop)}>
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
              {errors.crop ? <p className="text-sm text-destructive">{errors.crop}</p> : null}
            </Field>
              <fieldset className="min-w-0 flex-[3_1_20rem]" aria-describedby={errors.duration ? "req-duration-error" : undefined}>
                <legend className="mb-2 text-sm font-medium">{t("reqs.targets.duration")}</legend>
                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={Boolean(errors.duration)}>
                    <FieldLabel htmlFor="req-min-days" className="text-xs text-muted-foreground">
                      {t("reqs.targets.minDays")}
                    </FieldLabel>
                    <Input
                      id="req-min-days"
                      inputMode="numeric"
                      value={targets.minDays}
                      onChange={(e) => setTargets((x) => ({ ...x, minDays: e.target.value }))}
                      aria-invalid={Boolean(errors.duration)}
                    />
                  </Field>
                  <Field data-invalid={Boolean(errors.duration)}>
                    <FieldLabel htmlFor="req-max-days" className="text-xs text-muted-foreground">
                      {t("reqs.targets.maxDays")}
                    </FieldLabel>
                    <Input
                      id="req-max-days"
                      inputMode="numeric"
                      value={targets.maxDays}
                      onChange={(e) => setTargets((x) => ({ ...x, maxDays: e.target.value }))}
                      aria-invalid={Boolean(errors.duration)}
                    />
                  </Field>
                </div>
                {errors.duration ? (
                  <p id="req-duration-error" className="mt-1 text-sm text-destructive">
                    {errors.duration}
                  </p>
                ) : null}
              </fieldset>
            </div>
            <Field data-invalid={Boolean(errors.yield)} className="max-w-md">
              <FieldLabel htmlFor="req-yield">{t("reqs.targets.yield")}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="req-yield"
                  inputMode="decimal"
                  value={targets.yieldTarget}
                  onChange={(e) => setTargets((x) => ({ ...x, yieldTarget: e.target.value }))}
                  aria-invalid={Boolean(errors.yield)}
                  className="flex-1"
                />
                <Select value={targets.yieldUnit} onValueChange={(v) => setTargets((x) => ({ ...x, yieldUnit: v as Targets["yieldUnit"] }))}>
                  <SelectTrigger className="w-40" aria-label={t("reqs.targets.unit")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {YIELD_UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {t(`reqs.targets.units.${u}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {errors.yield ? <p className="text-sm text-destructive">{errors.yield}</p> : null}
            </Field>
          </div>
          {loading ? (
            <Spinner />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[48rem] text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="px-2 py-2 text-left font-bold">{t("reqs.fields.parameter")}</th>
                    <th className="w-28 px-2 py-2 text-left font-bold">{t("reqs.fields.unit")}</th>
                    <th className="w-24 px-2 py-2 text-left font-bold">{t("reqs.fields.min")}</th>
                    <th className="w-24 px-2 py-2 text-left font-bold">{t("reqs.fields.max")}</th>
                    <th className="px-2 py-2 text-left font-bold">{t("reqs.fields.notes")}</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className="border-t align-top">
                      <td className="p-2">
                        <Select
                          value={r.parameter_code || undefined}
                          onValueChange={(v) => set(r.key, { parameter_code: v, unit: r.unit || byCode.get(v)?.unit || "" })}
                          disabled={Boolean(rowId)}
                        >
                          <SelectTrigger className="w-full" aria-label={t("reqs.fields.parameter")} aria-invalid={Boolean(errors[r.key])}>
                            <SelectValue placeholder={t("reqs.multi.pickParameter")} />
                          </SelectTrigger>
                          <SelectContent>
                            {PARAMETER_CATEGORIES.map((cat) => {
                              const list = (params.data ?? []).filter((p) => p.kind === "numeric" && p.category === cat);
                              if (!list.length) return null;
                              return (
                                <SelectGroup key={cat}>
                                  <SelectLabel>{t(`soil.categories.${cat}`)}</SelectLabel>
                                  {list.map((p) => (
                                    <SelectItem key={p.code} value={p.code}>
                                      {name(p)}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              );
                            })}
                          </SelectContent>
                        </Select>
                        {errors[r.key] ? <p className="mt-1 text-xs text-destructive">{errors[r.key]}</p> : null}
                      </td>
                      <td className="p-2">
                        <Input value={r.unit} onChange={(e) => set(r.key, { unit: e.target.value })} placeholder="kg/acre" aria-label={t("reqs.fields.unit")} />
                      </td>
                      <td className="p-2">
                        <Input inputMode="decimal" value={r.min} onChange={(e) => set(r.key, { min: e.target.value })} aria-label={t("reqs.fields.min")} />
                      </td>
                      <td className="p-2">
                        <Input inputMode="decimal" value={r.max} onChange={(e) => set(r.key, { max: e.target.value })} aria-label={t("reqs.fields.max")} />
                      </td>
                      <td className="p-2">
                        <Input value={r.notes} maxLength={500} onChange={(e) => set(r.key, { notes: e.target.value })} aria-label={t("reqs.fields.notes")} />
                      </td>
                      <td className="p-2">
                        {!rowId ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("common.delete")}
                            onClick={() => {
                              if (r.id) setRemoved((x) => [...x, r.id!]);
                              setRows((rs) => (rs.length === 1 ? [blank()] : rs.filter((x) => x.key !== r.key)));
                            }}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!rowId ? (
            <Button type="button" variant="outline" onClick={() => setRows((rs) => [...rs, blank()])}>
              <Plus aria-hidden />
              {t("reqs.simple.addParameter")}
            </Button>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" disabled={pending} onClick={save}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
