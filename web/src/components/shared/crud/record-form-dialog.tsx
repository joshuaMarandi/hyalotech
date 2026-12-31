"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropNames } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { useFarmPlots } from "@/components/finance/expense-data";
import { cn } from "@/lib/utils";
import { useFormatArea } from "@/components/shared/area-value";
import { MappingField, type MappingTargets } from "./mapping-field";
import { TzLevelSelect, useTzLevel } from "@/components/forms/tz-location";
import { PointField, type PointTargets } from "./point-field";
import { LocationField, type LocationTargets } from "./location-field";

const NONE = "__none__";

/** `description` is shown under the field once the option is picked (what the choice means). */
export type Option = { value: string; label: string; description?: string };
export type FormValues = Record<string, string | boolean | string[]>;

type Base = {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  /** Width on wide screens: full row, half or a third. */
  span?: "full" | "half" | "third";
  disabledWhenEditing?: boolean;
};

export type FieldSpec = Base &
  (
    | { type: "text" | "email" | "tel" | "url"; placeholder?: string }
    | { type: "number"; integer?: boolean }
    | { type: "date" | "datetime"; max?: string }
    | { type: "textarea"; rows?: number }
    | { type: "select"; options: Option[]; allowNone?: string }
    | { type: "multi"; options: Option[] }
    | { type: "switch" }
    | { type: "region"; allowNone?: string }
    | { type: "district"; regionField: string }
    /** Stores the farmer id; the picked farmer shows by name. */
    | { type: "farmer" }
    /** A farm of the farmer in `farmerField`. */
    | { type: "farm"; farmerField: string; allowNone?: string }
    /** A plot of the farm in `farmField`; empty means the whole farm. */
    | { type: "plot"; farmField: string; allowNone?: string }
    /** Kept in the form and saved, but not shown (filled by another field). */
    | { type: "hidden" }
    /**
     * The boundary (GeoJSON text in `name`) and centre point, mapped in the
     * mapping window. Fills the other fields named here; area comes from the
     * boundary and altitude from the GPS or the elevation model.
     */
    | ({ type: "mapping" } & MappingTargets)
    /** One location (latitude in `name`), taken by GPS, a pin or an address search. */
    | ({ type: "point" } & PointTargets)
    /**
     * Region (id in `name`), district, ward and street from the Tanzania
     * Locations API, with a place search, as on the farmer form.
     */
    | ({ type: "location" } & LocationTargets)
  );

// Two columns in the dialog, three once it is wide (@5xl/dialog); "full" always spans the row.
const spanClass = { full: "sm:col-span-6", half: "sm:col-span-3 @5xl/dialog:col-span-2", third: "sm:col-span-2" } as const;

/**
 * A create/edit dialog driven by a field list and a Zod schema. Every value
 * is held as a string (or boolean / string list), and `onSave` turns the
 * validated values into a row.
 */
export function RecordFormDialog({
  open,
  onOpenChange,
  title,
  description,
  fields,
  schema,
  defaults,
  editing,
  initialFarmer,
  onSave,
  wide,
  inline,
  draftKey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: FieldSpec[];
  schema: z.ZodType<FormValues>;
  defaults: FormValues;
  editing: boolean;
  initialFarmer?: FarmerOption | null;
  /** Returns an error message, or nothing when saved. */
  onSave: (values: FormValues) => Promise<string | void>;
  wide?: boolean;
  /** Render as a page section instead of a dialog (direct visits to a "new" address). */
  inline?: boolean;
  /** Keeps unsaved input of a new record in this browser under this key until it is saved. */
  draftKey?: string;
}) {
  const t = useTranslations("common");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [farmers, setFarmers] = useState<Record<string, FarmerOption | null>>({});
  // The schemas are built per module; the resolver is typed for the generic values.
  const form = useForm<FormValues>({ resolver: zodResolver(schema as never) as unknown as Resolver<FormValues>, defaultValues: defaults });

  // Reset when the dialog opens (state while rendering, form in an effect).
  const [opened, setOpened] = useState(false);
  if (open && !opened) {
    setOpened(true);
    setError(null);
    const picked: Record<string, FarmerOption | null> = {};
    for (const f of fields) if (f.type === "farmer") picked[f.name] = initialFarmer ?? null;
    setFarmers(picked);
  } else if (!open && opened) {
    setOpened(false);
  }

  const storeKey = draftKey && !editing ? `hyalo.draft.${draftKey}` : null;
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!open) return;
    let values = defaults;
    let fromDraft = false;
    if (storeKey) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(storeKey) ?? "null");
        if (saved && typeof saved === "object") {
          values = { ...defaults, ...(saved as FormValues) };
          fromDraft = true;
        }
      } catch {
        // No draft.
      }
    }
    form.reset(values);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the "restored" note once per opening
    setRestored(fromDraft);
    // defaults is rebuilt by the caller on every render; reset only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form, storeKey]);

  // Keep what is typed, so a closed tab or a refresh does not lose it.
  useEffect(() => {
    if (!open || !storeKey) return;
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        try {
          window.localStorage.setItem(storeKey, JSON.stringify(values));
        } catch {
          // Storage full or blocked: the draft is not kept.
        }
      },
    });
  }, [open, form, storeKey]);

  const clearDraft = () => {
    if (!storeKey) return;
    try {
      window.localStorage.removeItem(storeKey);
    } catch {
      // Nothing to clear.
    }
  };
  const discardDraft = () => {
    clearDraft();
    form.reset(defaults);
    setRestored(false);
  };

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const message = await onSave(values);
      if (message) setError(message);
      else {
        clearDraft();
        onOpenChange(false);
      }
    }),
  );

  const formId = inline ? "record-form-page" : "record-form";
  const body = (
    <form id={formId} onSubmit={onSubmit} noValidate className="@container/dialog">
      {restored ? (
        <p className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-info-bg p-2.5 text-xs text-info">
          {t("draftRestored")}
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs text-info underline" onClick={discardDraft}>
            {t("discardDraft")}
          </Button>
        </p>
      ) : null}
      <FieldGroup className="grid gap-4 sm:grid-cols-6">
        {fields.map((f) => (
          <FormField
            key={f.name}
            spec={f}
            form={form}
            disabled={Boolean(editing && f.disabledWhenEditing)}
            farmer={farmers[f.type === "farm" ? f.farmerField : f.name] ?? null}
            setFarmer={(name, v) => setFarmers((s) => ({ ...s, [name]: v }))}
            fields={fields}
          />
        ))}
      </FieldGroup>
      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
  const buttons = (
    <>
      <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
        {t("cancel")}
      </Button>
      <Button type="submit" form={formId} disabled={pending}>
        {pending ? <Spinner /> : null}
        {pending ? t("saving") : t("save")}
      </Button>
    </>
  );

  if (inline) {
    return (
      <div className="space-y-4 rounded-xl border bg-card p-4 md:p-6">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {body}
        <div className="flex justify-end gap-2 border-t pt-4">{buttons}</div>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        className={cn("max-h-[94svh] w-[96vw] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,84rem)]", !wide && "sm:max-w-[min(96vw,48rem)]")}
        // Clicking outside does not close the form; Esc and Cancel do.
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="overflow-y-auto px-5 py-4">{body}</div>
        <DialogFooter className="border-t px-5 py-3">{buttons}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormField({
  spec,
  form,
  disabled,
  farmer,
  setFarmer,
  fields,
}: {
  spec: FieldSpec;
  form: ReturnType<typeof useForm<FormValues>>;
  disabled: boolean;
  farmer: FarmerOption | null;
  setFarmer: (name: string, v: FarmerOption | null) => void;
  fields: FieldSpec[];
}) {
  const t = useTranslations("common");
  const err = form.formState.errors[spec.name];
  const id = `rf_${spec.name}`;
  const label = (
    <FieldLabel htmlFor={id}>
      {spec.label}
      {spec.required ? " *" : ""}
    </FieldLabel>
  );
  const wrap = (control: React.ReactNode) => (
    <Field data-invalid={Boolean(err)} className={cn("col-span-1", spanClass[spec.span ?? "half"])}>
      {spec.type === "switch" ? null : label}
      {control}
      {spec.hint ? <FieldDescription>{spec.hint}</FieldDescription> : null}
      <FormFieldError error={err as never} />
    </Field>
  );

  switch (spec.type) {
    case "text":
    case "email":
    case "tel":
    case "url":
      return wrap(<Input id={id} type={spec.type} disabled={disabled} placeholder={spec.placeholder} aria-invalid={Boolean(err)} {...form.register(spec.name)} />);
    case "number":
      return wrap(<Input id={id} inputMode={spec.integer ? "numeric" : "decimal"} disabled={disabled} aria-invalid={Boolean(err)} {...form.register(spec.name)} />);
    case "date":
    case "datetime":
      return wrap(
        <Input id={id} type={spec.type === "date" ? "date" : "datetime-local"} max={spec.max} disabled={disabled} aria-invalid={Boolean(err)} {...form.register(spec.name)} />,
      );
    case "textarea":
      return wrap(<Textarea id={id} rows={spec.rows ?? 3} disabled={disabled} aria-invalid={Boolean(err)} {...form.register(spec.name)} />);
    case "switch":
      return wrap(
        <Controller
          control={form.control}
          name={spec.name}
          render={({ field }) => (
            <label htmlFor={id} className="flex items-center gap-3 text-sm font-medium">
              <Switch id={id} checked={Boolean(field.value)} disabled={disabled} onCheckedChange={field.onChange} />
              {spec.label}
            </label>
          )}
        />,
      );
    case "select":
      return wrap(
        <Controller
          control={form.control}
          name={spec.name}
          render={({ field }) => {
            const picked = spec.options.find((o) => o.value === String(field.value ?? ""));
            return (
              <>
                <SelectBox id={id} value={String(field.value ?? "")} onChange={field.onChange} options={spec.options} allowNone={spec.allowNone} disabled={disabled} invalid={Boolean(err)} />
                {picked?.description ? <FieldDescription>{picked.description}</FieldDescription> : null}
              </>
            );
          }}
        />,
      );
    case "multi":
      return wrap(
        <Controller
          control={form.control}
          name={spec.name}
          render={({ field }) => {
            const list = Array.isArray(field.value) ? field.value : [];
            return (
              <div id={id} className="flex flex-wrap gap-x-4 gap-y-2 rounded-md border p-3">
                {spec.options.map((o) => (
                  <label key={o.value} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={list.includes(o.value)}
                      disabled={disabled}
                      onCheckedChange={(c) => field.onChange(c ? [...list, o.value] : list.filter((v) => v !== o.value))}
                    />
                    {o.label}
                  </label>
                ))}
              </div>
            );
          }}
        />,
      );
    case "region":
      return wrap(<RegionSelect id={id} spec={spec} form={form} disabled={disabled} fields={fields} />);
    case "district":
      return wrap(<DistrictSelect id={id} spec={spec} form={form} disabled={disabled} />);
    case "farmer":
      return wrap(
        <FarmerPicker
          id={id}
          value={farmer}
          disabled={disabled}
          invalid={Boolean(err)}
          onChange={(f) => {
            setFarmer(spec.name, f);
            form.setValue(spec.name, f?.id ?? "", { shouldValidate: form.formState.isSubmitted });
            for (const other of fields) if (other.type === "farm" && other.farmerField === spec.name) form.setValue(other.name, "");
          }}
        />,
      );
    case "farm":
      return wrap(
        <FarmSelect id={id} spec={spec} form={form} disabled={disabled} farmerPicked={farmer} noneLabel={spec.allowNone} placeholder={t("chooseFarm")} fields={fields} />,
      );
    case "plot":
      return wrap(<PlotSelect id={id} spec={spec} form={form} disabled={disabled} />);
    case "hidden":
      return null;
    case "mapping":
      return wrap(<MappingField id={id} spec={spec} form={form} disabled={disabled} />);
    case "point":
      return wrap(<PointField id={id} spec={spec} form={form} disabled={disabled} />);
    case "location":
      return (
        <Field className={cn("col-span-1", spanClass.full)}>
          <LocationField spec={spec} form={form} disabled={disabled} />
          {spec.hint ? <FieldDescription>{spec.hint}</FieldDescription> : null}
        </Field>
      );
  }
}

function SelectBox({
  id,
  value,
  onChange,
  options,
  allowNone,
  disabled,
  invalid,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  allowNone?: string;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <Select value={value || (allowNone ? NONE : "")} onValueChange={(v) => onChange(v === NONE ? "" : v)} disabled={disabled}>
      <SelectTrigger id={id} className="w-full" aria-invalid={invalid}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {allowNone ? <SelectItem value={NONE}>{allowNone}</SelectItem> : null}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} title={o.description}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RegionSelect({ id, spec, form, disabled, fields }: { id: string; spec: FieldSpec; form: ReturnType<typeof useForm<FormValues>>; disabled: boolean; fields: FieldSpec[] }) {
  const t = useTranslations("common");
  const value = useWatch({ control: form.control, name: spec.name });
  const state = useTzLevel("region", "root", value ? Number(value) : null);
  return (
    <TzLevelSelect
      id={id}
      level="region"
      state={state}
      parentUrl="root"
      disabled={disabled}
      allowNone={spec.required ? undefined : spec.type === "region" && spec.allowNone ? spec.allowNone : t("none")}
      onPicked={(ids) => {
        form.setValue(spec.name, ids?.region_id ? String(ids.region_id) : "", { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
        for (const other of fields) if (other.type === "district" && other.regionField === spec.name) form.setValue(other.name, "", { shouldDirty: true });
      }}
    />
  );
}

function DistrictSelect({ id, spec, form, disabled }: { id: string; spec: Extract<FieldSpec, { type: "district" }>; form: ReturnType<typeof useForm<FormValues>>; disabled: boolean }) {
  const t = useTranslations("common");
  const region = useWatch({ control: form.control, name: spec.regionField });
  const value = useWatch({ control: form.control, name: spec.name });
  const regionState = useTzLevel("region", "root", region ? Number(region) : null);
  const state = useTzLevel("district", regionState.url, value ? Number(value) : null);
  return (
    <TzLevelSelect
      id={id}
      level="district"
      state={state}
      parentUrl={regionState.url}
      disabled={disabled || !region}
      allowNone={t("none")}
      onPicked={(ids) => form.setValue(spec.name, ids?.district_id ? String(ids.district_id) : "", { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
    />
  );
}

function FarmSelect({
  id,
  spec,
  form,
  disabled,
  farmerPicked,
  noneLabel,
  placeholder,
  fields,
}: {
  id: string;
  spec: Extract<FieldSpec, { type: "farm" }>;
  form: ReturnType<typeof useForm<FormValues>>;
  disabled: boolean;
  farmerPicked: FarmerOption | null;
  noneLabel?: string;
  placeholder: string;
  fields: FieldSpec[];
}) {
  const formatArea = useFormatArea();
  const cropName = useCropNames();
  const farmerId = String(useWatch({ control: form.control, name: spec.farmerField }) ?? "") || farmerPicked?.id || "";
  const current = String(useWatch({ control: form.control, name: spec.name }) ?? "");
  const farms = useQuery({
    queryKey: ["farmer-farms", farmerId],
    enabled: Boolean(farmerId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farm_plots")
        .select("id, farm_code, name, crop, size_ha")
        .eq("farmer_id", farmerId)
        .is("deleted_at", null)
        .order("farm_code");
      if (error) throw error;
      return data;
    },
  });
  const options = (farms.data ?? []).map((f) => ({
    value: f.id,
    label: `${f.farm_code}${f.name ? ` ${f.name}` : ""} - ${cropName(f.crop)}, ${formatArea(Number(f.size_ha) * 10000)}`,
  }));
  if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: current.slice(0, 8) });
  return (
    <Controller
      control={form.control}
      name={spec.name}
      render={({ field }) => (
        <SelectBox
          id={id}
          value={String(field.value ?? "")}
          disabled={disabled || !farmerId}
          allowNone={noneLabel}
          placeholder={placeholder}
          options={options}
          onChange={(v) => {
            field.onChange(v);
            for (const other of fields) if (other.type === "plot" && other.farmField === spec.name) form.setValue(other.name, "");
          }}
        />
      )}
    />
  );
}

function PlotSelect({ id, spec, form, disabled }: { id: string; spec: Extract<FieldSpec, { type: "plot" }>; form: ReturnType<typeof useForm<FormValues>>; disabled: boolean }) {
  const t = useTranslations("common");
  const formatArea = useFormatArea();
  const farmId = String(useWatch({ control: form.control, name: spec.farmField }) ?? "");
  const plots = useFarmPlots(farmId);
  const options = (plots.data ?? [])
    .filter((p) => !p.is_whole_farm)
    .map((p) => ({ value: p.id, label: `${p.name}${p.area_ha ? `, ${formatArea(Number(p.area_ha) * 10000)}` : ""}` }));
  return (
    <Controller
      control={form.control}
      name={spec.name}
      render={({ field }) => (
        <SelectBox
          id={id}
          value={String(field.value ?? "")}
          disabled={disabled || !farmId}
          allowNone={spec.allowNone ?? t("wholeFarm")}
          options={options}
          onChange={field.onChange}
        />
      )}
    />
  );
}
