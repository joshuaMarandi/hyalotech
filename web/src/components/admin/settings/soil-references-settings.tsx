"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Plus, Ruler, Search, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useCan } from "@/components/providers/session-provider";
import { useParameterName, useSoilParameters, useSoilReferences } from "@/components/soil/soil-data";
import { createClient } from "@/lib/supabase/client";
import { REF_LEVELS, type SoilReference } from "@/lib/soil/reference";

const NONE = "__none";
const DERIVED = ["c_n_ratio", "esp"] as const;

const optNum = z.string().trim().refine((v) => v === "" || Number.isFinite(Number(v)), { message: "number" });

const schema = z
  .object({
    source: z.string().min(1, "required"),
    name_en: z.string().trim().min(1, "required"),
    name_sw: z.string().trim(),
    unit: z.string().trim(),
    test_method: z.string().trim(),
    variant_kind: z.string(),
    texture_class: z.string(),
    is_default: z.boolean(),
    convert_factor: optNum,
    notes: z.string().trim(),
    is_active: z.boolean(),
    bands: z
      .array(
        z.object({
          level: z.string(),
          label_en: z.string().trim(),
          label_sw: z.string().trim(),
          range_text: z.string().trim().min(1, "required"),
          upper: optNum,
          upper_inclusive: z.boolean(),
        }),
      )
      .min(2, "bands"),
  })
  .superRefine((v, ctx) => {
    if (v.variant_kind === "texture" && v.texture_class === NONE) ctx.addIssue({ code: "custom", path: ["texture_class"], message: "required" });
    v.bands.forEach((b, i) => {
      if (b.level === NONE && !b.label_en) ctx.addIssue({ code: "custom", path: ["bands", i, "label_en"], message: "label" });
      if (i < v.bands.length - 1 && b.upper === "") ctx.addIssue({ code: "custom", path: ["bands", i, "upper"], message: "upper" });
      const prev = v.bands[i - 1]?.upper;
      if (i > 0 && i < v.bands.length - 1 && prev && b.upper && Number(b.upper) < Number(prev))
        ctx.addIssue({ code: "custom", path: ["bands", i, "upper"], message: "order" });
    });
  });

type FormValues = z.infer<typeof schema>;

const emptyBand = { level: NONE, label_en: "", label_sw: "", range_text: "", upper: "", upper_inclusive: true };
const fiveBands = (): FormValues["bands"] => REF_LEVELS.map((level) => ({ ...emptyBand, level }));

const empty: FormValues = {
  source: "",
  name_en: "",
  name_sw: "",
  unit: "",
  test_method: "",
  variant_kind: NONE,
  texture_class: NONE,
  is_default: true,
  convert_factor: "1",
  notes: "",
  is_active: true,
  bands: fiveBands(),
};

/** Settings > Soil test configuration references: the ranges that turn a lab value into very low ... very high. Removing deactivates. */
export function SoilReferencesSettings() {
  const t = useTranslations();
  const locale = useLocale();
  const canEdit = useCan("settings", "edit");
  const refs = useSoilReferences();
  const [q, setQ] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; row: SoilReference | null }>({ open: false, row: null });
  const [removing, setRemoving] = useState<SoilReference | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  const name = (r: SoilReference) => (locale === "sw" ? r.name_sw : r.name_en);
  const bandLabel = (b: SoilReference["bands"][number]) => (locale === "sw" ? b.label_sw || b.label_en : b.label_en || b.label_sw);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (refs.data ?? [])
      .filter((r) => showInactive || r.is_active)
      .filter((r) => !needle || [r.name_en, r.name_sw, r.unit, r.test_method ?? "", r.texture_class ?? ""].some((v) => v.toLowerCase().includes(needle)));
  }, [refs.data, q, showInactive]);

  const setActive = async (r: SoilReference, active: boolean) => {
    setBusy(true);
    const { error } = await createClient().from("soil_reference_ranges").update({ is_active: active }).eq("id", r.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(t(active ? "soilRefs.restored" : "soilRefs.removed"));
    setRemoving(null);
    void queryClient.invalidateQueries({ queryKey: ["ref", "soil-references"] });
  };

  const variant = (r: SoilReference) =>
    r.variant_kind === "texture" && r.texture_class
      ? t("soilRefs.textureVariant", { texture: t(`soil.reference.texture.${r.texture_class}`) })
      : r.variant_kind === "method"
        ? t("soilRefs.methodVariant")
        : "";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">{t("soilRefs.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("soilRefs.description")}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <InputGroup className="w-full max-w-xs">
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput placeholder={t("soilRefs.search")} aria-label={t("soilRefs.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </InputGroup>
          <Label className="flex items-center gap-2 text-sm font-normal">
            <Switch checked={showInactive} onCheckedChange={setShowInactive} />
            {t("soilRefs.showRemoved")}
          </Label>
        </div>
        {canEdit ? (
          <Button onClick={() => setDialog({ open: true, row: null })}>
            <Plus aria-hidden />
            {t("soilRefs.add")}
          </Button>
        ) : null}
      </div>
      <div className="rounded-lg border bg-card">
        {refs.isPending ? (
          <Skeleton className="m-4 h-40" />
        ) : refs.isError ? (
          <p className="m-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">{refs.error.message}</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={Ruler} title={q ? t("table.noMatches") : t("soilRefs.empty")} className="border-0" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-bold">{t("soilRefs.cols.parameter")}</TableHead>
                <TableHead className="font-bold">{t("soilRefs.cols.unit")}</TableHead>
                {REF_LEVELS.map((l) => (
                  <TableHead key={l} className="font-bold">
                    {t(`soil.rating.${l}`)}
                  </TableHead>
                ))}
                <TableHead className="font-bold">{t("soilRefs.cols.method")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const fiveLevel = r.bands.every((b) => b.level) && r.bands.length === REF_LEVELS.length;
                return (
                  <TableRow key={r.id} className={r.is_active ? undefined : "opacity-60"}>
                    <TableCell className="align-top">
                      <div className="font-medium">{name(r)}</div>
                      <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                        {variant(r) ? <span>{variant(r)}</span> : null}
                        {r.variant_kind && r.is_default ? <span>({t("soilRefs.default")})</span> : null}
                        {!r.is_active ? <StatusBadge tone="neutral">{t("soilRefs.removedBadge")}</StatusBadge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">{r.unit}</TableCell>
                    {fiveLevel ? (
                      REF_LEVELS.map((l) => (
                        <TableCell key={l} className="align-top text-sm tabular-nums">
                          {r.bands.find((b) => b.level === l)?.range_text ?? ""}
                        </TableCell>
                      ))
                    ) : (
                      <TableCell colSpan={REF_LEVELS.length} className="align-top text-sm">
                        <ul className="space-y-0.5">
                          {r.bands.map((b) => (
                            <li key={b.position}>
                              <span className="font-medium">{b.level ? t(`soil.rating.${b.level}`) : bandLabel(b)}</span>
                              <span className="text-muted-foreground">: {b.range_text}</span>
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                    )}
                    <TableCell className="align-top text-sm">{r.test_method}</TableCell>
                    <TableCell className="align-top">
                      {canEdit ? (
                        <RowActions
                          onEdit={() => setDialog({ open: true, row: r })}
                          onArchive={r.is_active ? () => setRemoving(r) : undefined}
                          onRestore={r.is_active ? undefined : () => void setActive(r, true)}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
      <ReferenceDialog open={dialog.open} row={dialog.row} onOpenChange={(open) => setDialog((s) => ({ ...s, open }))} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("soilRefs.removeTitle")}
        description={t("soilRefs.removeText")}
        confirmLabel={t("common.remove")}
        destructive
        pending={busy}
        onConfirm={() => removing && void setActive(removing, false)}
      />
    </div>
  );
}

function ReferenceDialog({ open, row, onOpenChange }: { open: boolean; row: SoilReference | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const params = useSoilParameters();
  const paramName = useParameterName();
  const [pending, startTransition] = useTransition();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: empty });
  const bands = useFieldArray({ control: form.control, name: "bands" });
  const { errors } = form.formState;
  const variantKind = useWatch({ control: form.control, name: "variant_kind" });

  useEffect(() => {
    if (!open) return;
    form.reset(
      row
        ? {
            source: row.derive ? `derive:${row.derive}` : `param:${row.parameter_code}`,
            name_en: row.name_en,
            name_sw: row.name_sw,
            unit: row.unit,
            test_method: row.test_method ?? "",
            variant_kind: row.variant_kind ?? NONE,
            texture_class: row.texture_class ?? NONE,
            is_default: row.is_default,
            convert_factor: String(row.convert_factor ?? 1),
            notes: row.notes ?? "",
            is_active: row.is_active,
            bands: row.bands
              .slice()
              .sort((a, b) => a.position - b.position)
              .map((b) => ({
                level: b.level ?? NONE,
                label_en: b.label_en ?? "",
                label_sw: b.label_sw ?? "",
                range_text: b.range_text,
                upper: b.upper === null ? "" : String(b.upper),
                upper_inclusive: b.upper_inclusive,
              })),
          }
        : empty,
    );
  }, [open, row, form]);

  const pickSource = (value: string) => {
    form.setValue("source", value, { shouldValidate: true });
    if (row) return;
    if (value.startsWith("param:")) {
      const p = params.data?.find((x) => x.code === value.slice(6));
      if (p) {
        form.setValue("name_en", p.name_en);
        form.setValue("name_sw", p.name_sw);
        form.setValue("unit", p.unit ?? "");
      }
    } else if (value.startsWith("derive:")) {
      const d = value.slice(7) as (typeof DERIVED)[number];
      form.setValue("name_en", t(`soilRefs.derived.${d}`));
      form.setValue("name_sw", t(`soilRefs.derived.${d}`));
      form.setValue("unit", d === "esp" ? "%" : "");
    }
  };

  const msg = (m?: string) =>
    m === "required"
      ? t("validation.required")
      : m === "number"
        ? t("validation.number")
        : m === "label"
          ? t("soilRefs.errors.label")
          : m === "upper"
            ? t("soilRefs.errors.upper")
            : m === "order"
              ? t("soilRefs.errors.order")
              : m === "bands"
                ? t("soilRefs.errors.bands")
                : m;

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const ref = {
        id: row?.id ?? "",
        parameter_code: v.source.startsWith("param:") ? v.source.slice(6) : "",
        derive: v.source.startsWith("derive:") ? v.source.slice(7) : "",
        name_en: v.name_en,
        name_sw: v.name_sw,
        unit: v.unit,
        test_method: v.test_method,
        variant_kind: v.variant_kind === NONE ? "" : v.variant_kind,
        texture_class: v.variant_kind === "texture" && v.texture_class !== NONE ? v.texture_class : "",
        is_default: v.variant_kind === NONE ? true : v.is_default,
        convert_factor: v.convert_factor || "1",
        source: row?.source ?? "",
        notes: v.notes,
        display_order: row?.display_order ?? "",
        is_active: v.is_active,
      };
      const payload = v.bands.map((b) => ({
        level: b.level === NONE ? "" : b.level,
        label_en: b.label_en,
        label_sw: b.label_sw,
        range_text: b.range_text,
        upper: b.upper,
        upper_inclusive: b.upper_inclusive,
      }));
      const { error } = await createClient().rpc("save_soil_reference", { p_ref: ref, p_bands: payload });
      if (error) return void toast.error(error.message);
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["ref", "soil-references"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{row ? t("soilRefs.editTitle") : t("soilRefs.addTitle")}</DialogTitle>
          <DialogDescription>{t("soilRefs.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="soil-ref-form" onSubmit={onSubmit} className="space-y-5">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="ref-source">{t("soilRefs.cols.parameter")}</FieldLabel>
              <Controller
                control={form.control}
                name="source"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={pickSource}>
                    <SelectTrigger id="ref-source" className="w-full">
                      <SelectValue placeholder={t("reqs.multi.pickParameter")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(params.data ?? []).map((p) => (
                        <SelectItem key={p.code} value={`param:${p.code}`}>
                          {paramName(p)}
                        </SelectItem>
                      ))}
                      {DERIVED.map((d) => (
                        <SelectItem key={d} value={`derive:${d}`}>
                          {t(`soilRefs.derived.${d}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError>{msg(errors.source?.message)}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-unit">{t("soilRefs.cols.unit")}</FieldLabel>
              <Input id="ref-unit" {...form.register("unit")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-name-en">{t("soilRefs.fields.nameEn")}</FieldLabel>
              <Input id="ref-name-en" {...form.register("name_en")} />
              <FieldError>{msg(errors.name_en?.message)}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-name-sw">{t("soilRefs.fields.nameSw")}</FieldLabel>
              <Input id="ref-name-sw" {...form.register("name_sw")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-method">{t("soilRefs.cols.method")}</FieldLabel>
              <Input id="ref-method" {...form.register("test_method")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-factor">{t("soilRefs.fields.factor")}</FieldLabel>
              <Input id="ref-factor" inputMode="decimal" {...form.register("convert_factor")} />
              <FieldDescription>{t("soilRefs.fields.factorHint")}</FieldDescription>
              <FieldError>{msg(errors.convert_factor?.message)}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="ref-variant">{t("soilRefs.fields.variant")}</FieldLabel>
              <Controller
                control={form.control}
                name="variant_kind"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="ref-variant" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("soilRefs.variants.none")}</SelectItem>
                      <SelectItem value="texture">{t("soilRefs.variants.texture")}</SelectItem>
                      <SelectItem value="method">{t("soilRefs.variants.method")}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>{t("soilRefs.fields.variantHint")}</FieldDescription>
            </Field>
            {variantKind === "texture" ? (
              <Field>
                <FieldLabel htmlFor="ref-texture">{t("soilRefs.fields.texture")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="texture_class"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="ref-texture" className="w-full">
                        <SelectValue placeholder={t("common.select")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(["clayey", "loamy", "sandy"] as const).map((c) => (
                          <SelectItem key={c} value={c}>
                            {t(`soil.reference.texture.${c}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError>{msg(errors.texture_class?.message)}</FieldError>
              </Field>
            ) : null}
            {variantKind !== NONE ? (
              <Controller
                control={form.control}
                name="is_default"
                render={({ field }) => (
                  <Label className="flex items-center gap-2 self-end pb-2 text-sm font-normal">
                    <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
                    {t("soilRefs.fields.isDefault")}
                  </Label>
                )}
              />
            ) : null}
          </FieldGroup>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">{t("soilRefs.bands")}</h3>
                <p className="text-xs text-muted-foreground">{t("soilRefs.bandsHint")}</p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-36 font-bold">{t("soilRefs.bandCols.level")}</TableHead>
                    <TableHead className="min-w-32 font-bold">{t("soilRefs.bandCols.label")}</TableHead>
                    <TableHead className="min-w-28 font-bold">{t("soilRefs.bandCols.range")}</TableHead>
                    <TableHead className="min-w-24 font-bold">{t("soilRefs.bandCols.upper")}</TableHead>
                    <TableHead className="font-bold">{t("soilRefs.bandCols.inclusive")}</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">{t("common.actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bands.fields.map((f, i) => {
                    const last = i === bands.fields.length - 1;
                    const be = errors.bands?.[i];
                    return (
                      <TableRow key={f.id}>
                        <TableCell className="align-top">
                          <Controller
                            control={form.control}
                            name={`bands.${i}.level`}
                            render={({ field }) => (
                              <Select value={field.value} onValueChange={field.onChange}>
                                <SelectTrigger className="w-full" aria-label={t("soilRefs.bandCols.level")}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {REF_LEVELS.map((l) => (
                                    <SelectItem key={l} value={l}>
                                      {t(`soil.rating.${l}`)}
                                    </SelectItem>
                                  ))}
                                  <SelectItem value={NONE}>{t("soilRefs.customClass")}</SelectItem>
                                </SelectContent>
                              </Select>
                            )}
                          />
                        </TableCell>
                        <TableCell className="space-y-1 align-top">
                          <Input aria-label={t("soilRefs.fields.labelEn")} placeholder={t("soilRefs.fields.labelEn")} {...form.register(`bands.${i}.label_en`)} />
                          <Input aria-label={t("soilRefs.fields.labelSw")} placeholder={t("soilRefs.fields.labelSw")} {...form.register(`bands.${i}.label_sw`)} />
                          <FieldError>{msg(be?.label_en?.message)}</FieldError>
                        </TableCell>
                        <TableCell className="align-top">
                          <Input aria-label={t("soilRefs.bandCols.range")} placeholder="0.5 - 1.0" {...form.register(`bands.${i}.range_text`)} />
                          <FieldError>{msg(be?.range_text?.message)}</FieldError>
                        </TableCell>
                        <TableCell className="align-top">
                          {last ? (
                            <span className="text-xs text-muted-foreground">{t("soilRefs.noUpper")}</span>
                          ) : (
                            <>
                              <Input aria-label={t("soilRefs.bandCols.upper")} inputMode="decimal" {...form.register(`bands.${i}.upper`)} />
                              <FieldError>{msg(be?.upper?.message)}</FieldError>
                            </>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          {last ? null : (
                            <Controller
                              control={form.control}
                              name={`bands.${i}.upper_inclusive`}
                              render={({ field }) => (
                                <Checkbox
                                  className="mt-2"
                                  aria-label={t("soilRefs.bandCols.inclusive")}
                                  checked={field.value}
                                  onCheckedChange={(c) => field.onChange(c === true)}
                                />
                              )}
                            />
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <Button type="button" variant="ghost" size="icon" aria-label={t("common.remove")} disabled={bands.fields.length <= 2} onClick={() => bands.remove(i)}>
                            <Trash2 aria-hidden />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <FieldError>{msg(errors.bands?.root?.message ?? errors.bands?.message)}</FieldError>
            <Button type="button" variant="outline" size="sm" onClick={() => bands.append({ ...emptyBand })}>
              <Plus aria-hidden />
              {t("soilRefs.addBand")}
            </Button>
          </div>

          <Field>
            <FieldLabel htmlFor="ref-notes">{t("reqs.fields.notes")}</FieldLabel>
            <Textarea id="ref-notes" rows={2} {...form.register("notes")} />
          </Field>
          <Controller
            control={form.control}
            name="is_active"
            render={({ field }) => (
              <Label className="flex items-center gap-2 text-sm font-normal">
                <Switch checked={field.value} onCheckedChange={field.onChange} />
                {t("soilRefs.fields.active")}
              </Label>
            )}
          />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="soil-ref-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
