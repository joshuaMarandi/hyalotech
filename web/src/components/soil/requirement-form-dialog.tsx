"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan } from "@/components/providers/session-provider";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { NUTRIENT_KEYS } from "@/lib/validation";
import { useParameterName, useSoilParameters } from "./soil-data";

type Row = {
  key: string;
  id: string | null;
  parameter_code: string;
  bounds: [string, string, string, string];
  nutrient: string;
  rates: [string, string, string, string, string];
  notes: string;
};

const NONE = "__none__";
let seq = 0;
const blank = (): Row => ({ key: `r${++seq}`, id: null, parameter_code: "", bounds: ["", "", "", ""], nutrient: "", rates: ["", "", "", "", ""], notes: "" });
const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Number(v)));
const num = (v: string) => {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
};

type DbRow = {
  id: string;
  parameter_code: string | null;
  bound_1: number | null;
  bound_2: number | null;
  bound_3: number | null;
  bound_4: number | null;
  apply_nutrient: string | null;
  rate_1: number | null;
  rate_2: number | null;
  rate_3: number | null;
  rate_4: number | null;
  rate_5: number | null;
  notes: string | null;
};

async function loadCrop(crop: string): Promise<DbRow[]> {
  const { data, error } = await createClient()
    .from("crop_requirements")
    .select("id, parameter_code, bound_1, bound_2, bound_3, bound_4, apply_nutrient, rate_1, rate_2, rate_3, rate_4, rate_5, notes")
    .eq("crop", crop)
    .not("parameter_code", "is", null);
  if (error) throw error;
  return data as DbRow[];
}

const toRow = (r: DbRow, keepId: boolean): Row => ({
  key: `r${++seq}`,
  id: keepId ? r.id : null,
  parameter_code: r.parameter_code ?? "",
  bounds: [str(r.bound_1), str(r.bound_2), str(r.bound_3), str(r.bound_4)],
  nutrient: r.apply_nutrient ?? "",
  rates: [str(r.rate_1), str(r.rate_2), str(r.rate_3), str(r.rate_4), str(r.rate_5)],
  notes: r.notes ?? "",
});

/**
 * All requirements of one crop in a single dialog: one row per parameter with
 * four boundaries, the nutrient and five application rates. Mistakes show on
 * the row before anything is saved.
 */
export function RequirementFormDialog({ open, onOpenChange, crop: initialCrop }: { open: boolean; onOpenChange: (open: boolean) => void; crop: string | null }) {
  const t = useTranslations();
  const name = useParameterName();
  const crops = useCrops();
  const params = useSoilParameters();
  const canDelete = useCan("crop_requirements", "delete");
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [crop, setCrop] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [tried, setTried] = useState(false);

  const ratable = useMemo(() => (params.data ?? []).filter((p) => p.kind === "numeric"), [params.data]);
  const byCode = useMemo(() => new Map(ratable.map((p) => [p.code, p])), [ratable]);

  const openCrop = async (code: string) => {
    setCrop(code);
    setRemoved([]);
    setTried(false);
    if (!code) return setRows([blank()]);
    setLoading(true);
    try {
      const existing = await loadCrop(code);
      setRows(existing.length ? existing.map((r) => toRow(r, true)) : [blank()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    // Loads the crop's rows each time the dialog opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void openCrop(initialCrop ?? "");
  }, [open, initialCrop]);

  const copyFrom = async (source: string) => {
    try {
      const src = await loadCrop(source);
      const have = new Set(rows.map((r) => r.parameter_code).filter(Boolean));
      const added = src.filter((r) => r.parameter_code && !have.has(r.parameter_code)).map((r) => toRow(r, false));
      setRows((current) => [...current.filter((r) => r.parameter_code || r.id), ...added]);
      toast.info(t("reqs.multi.copied", { count: added.length }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const errors = useMemo(() => {
    const out = new Map<string, string>();
    const seen = new Set<string>();
    for (const r of rows) {
      if (!r.parameter_code) {
        if (r.bounds.some(Boolean) || r.rates.some(Boolean) || r.notes) out.set(r.key, t("reqs.multi.pickParameter"));
        continue;
      }
      if (seen.has(r.parameter_code)) {
        out.set(r.key, t("reqs.multi.duplicate"));
        continue;
      }
      seen.add(r.parameter_code);
      const b = r.bounds.map(num);
      const rates = r.rates.map(num);
      if ([...b, ...rates].some((v) => Number.isNaN(v))) out.set(r.key, t("reqs.multi.notNumber"));
      else if (b.some((v) => v === null) && b.some((v) => v !== null)) out.set(r.key, t("reqs.multi.allFour"));
      else if (b[0] !== null && !(b[0]! < b[1]! && b[1]! < b[2]! && b[2]! < b[3]!)) out.set(r.key, t("reqs.multi.ascending"));
      else if (rates.some((v) => v !== null && v < 0)) out.set(r.key, t("reqs.multi.negative"));
    }
    return out;
  }, [rows, t]);

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = () => {
    setTried(true);
    if (!crop) return void toast.error(t("reqs.multi.pickCrop"));
    if (errors.size) return void toast.error(t("reqs.multi.fixRows"));
    startTransition(async () => {
      const db = createClient();
      const filled = rows.filter((r) => r.parameter_code);
      const payload = (r: Row) => {
        const b = r.bounds.map(num);
        const rates = r.rates.map(num);
        return {
          crop,
          parameter_code: r.parameter_code,
          unit: byCode.get(r.parameter_code)?.unit ?? "",
          bound_1: b[0],
          bound_2: b[1],
          bound_3: b[2],
          bound_4: b[3],
          apply_nutrient: r.nutrient || null,
          rate_1: rates[0],
          rate_2: rates[1],
          rate_3: rates[2],
          rate_4: rates[3],
          rate_5: rates[4],
          notes: r.notes.trim() || null,
        };
      };
      for (const id of removed) {
        const { error } = await db.from("crop_requirements").delete().eq("id", id);
        if (error) return void toast.error(error.message);
      }
      for (const r of filled.filter((x) => x.id)) {
        const { error } = await db.from("crop_requirements").update(payload(r)).eq("id", r.id!);
        if (error) return void toast.error(`${name(byCode.get(r.parameter_code))}: ${error.message}`);
      }
      const inserts = filled.filter((x) => !x.id).map(payload);
      if (inserts.length) {
        const { error } = await db.from("crop_requirements").insert(inserts);
        if (error) return void toast.error(error.message);
      }
      toast.success(t("reqs.multi.saved", { count: filled.length }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["crop-requirements"] });
      onOpenChange(false);
    });
  };

  const levels = ["very_low", "low", "moderate", "high", "very_high"] as const;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        className="grid max-h-[94svh] w-[96vw] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,84rem)]"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b p-6">
          <DialogTitle>{t("reqs.multi.title")}</DialogTitle>
          <DialogDescription>{t("reqs.multi.description")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto p-6">
          <div className="flex flex-wrap items-end gap-4">
            <Field className="w-56">
              <FieldLabel htmlFor="req_crop">{t("soil.fields.crop")} *</FieldLabel>
              <Select value={crop || undefined} onValueChange={(v) => void openCrop(v)} disabled={Boolean(initialCrop)}>
                <SelectTrigger id="req_crop" className="w-full">
                  <SelectValue placeholder={t("reqs.multi.pickCrop")} />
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
            {crop ? (
              <Field className="w-64">
                <FieldLabel htmlFor="req_copy">{t("reqs.multi.copyFrom")}</FieldLabel>
                <Select value="" onValueChange={(v) => void copyFrom(v)}>
                  <SelectTrigger id="req_copy" className="w-full">
                    <Copy aria-hidden />
                    <SelectValue placeholder={t("reqs.multi.copyPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(crops.data ?? [])
                      .filter((c) => c.code !== crop)
                      .map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
          </div>

          <p className="text-sm text-muted-foreground">{t("reqs.multi.levelsHint")}</p>

          {loading || params.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : crop ? (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[72rem] text-sm">
                <thead className="bg-muted text-left text-xs">
                  <tr>
                    <th className="p-2 font-semibold">{t("reqs.fields.parameter")}</th>
                    <th className="p-2 font-semibold">{t("reqs.fields.unit")}</th>
                    {[1, 2, 3, 4].map((i) => (
                      <th key={i} className="p-2 font-semibold">
                        {t(`reqs.bounds.b${i as 1}`)}
                      </th>
                    ))}
                    <th className="p-2 font-semibold">{t("reqs.fields.applyNutrient")}</th>
                    {levels.map((l) => (
                      <th key={l} className="p-2 font-semibold">
                        {t(`soil.rating.${l}`)}
                      </th>
                    ))}
                    <th className="p-2 font-semibold">{t("reqs.fields.notes")}</th>
                    <th className="p-2">
                      <span className="sr-only">{t("common.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const error = tried || r.parameter_code ? errors.get(r.key) : undefined;
                    const p = byCode.get(r.parameter_code);
                    return (
                      <tr key={r.key} className="border-t align-top" data-invalid={Boolean(error)}>
                        <td className="w-52 p-2">
                          <Select value={r.parameter_code || undefined} onValueChange={(v) => setRow(r.key, { parameter_code: v })}>
                            <SelectTrigger className="w-full" aria-label={t("reqs.fields.parameter")} aria-invalid={Boolean(error)}>
                              <SelectValue placeholder={t("reqs.multi.pickParameter")} />
                            </SelectTrigger>
                            <SelectContent>
                              {ratable.map((x) => (
                                <SelectItem key={x.code} value={x.code}>
                                  {name(x)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
                        </td>
                        <td className="p-2 pt-4 text-muted-foreground">{p?.unit || "-"}</td>
                        {r.bounds.map((b, i) => (
                          <td key={i} className="w-20 p-2">
                            <Input
                              inputMode="decimal"
                              value={b}
                              aria-label={t(`reqs.bounds.b${(i + 1) as 1}`)}
                              onChange={(e) => {
                                const bounds = [...r.bounds] as Row["bounds"];
                                bounds[i] = e.target.value;
                                setRow(r.key, { bounds });
                              }}
                            />
                          </td>
                        ))}
                        <td className="w-32 p-2">
                          <Select value={r.nutrient || NONE} onValueChange={(v) => setRow(r.key, { nutrient: v === NONE ? "" : v })}>
                            <SelectTrigger className="w-full" aria-label={t("reqs.fields.applyNutrient")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>{t("reqs.adviceOnly")}</SelectItem>
                              {NUTRIENT_KEYS.map((k) => (
                                <SelectItem key={k} value={k}>
                                  {t(`recs.nutrients.${k}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        {r.rates.map((v, i) => (
                          <td key={i} className="w-20 p-2">
                            <Input
                              inputMode="decimal"
                              value={v}
                              disabled={!r.nutrient}
                              aria-label={t(`soil.rating.${levels[i]}`)}
                              onChange={(e) => {
                                const rates = [...r.rates] as Row["rates"];
                                rates[i] = e.target.value;
                                setRow(r.key, { rates });
                              }}
                            />
                          </td>
                        ))}
                        <td className="w-44 p-2">
                          <Input value={r.notes} maxLength={500} aria-label={t("reqs.fields.notes")} onChange={(e) => setRow(r.key, { notes: e.target.value })} />
                        </td>
                        <td className="p-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("reqs.multi.removeRow")}
                            disabled={Boolean(r.id) && !canDelete}
                            onClick={() => {
                              if (r.id) setRemoved((x) => [...x, r.id!]);
                              setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]));
                            }}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("reqs.multi.pickCropFirst")}</p>
          )}
          {crop ? (
            <Button type="button" variant="outline" onClick={() => setRows((rs) => [...rs, blank()])}>
              <Plus aria-hidden />
              {t("reqs.multi.addRow")}
            </Button>
          ) : null}
        </div>
        <DialogFooter className="border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={save} disabled={pending || !crop}>
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
