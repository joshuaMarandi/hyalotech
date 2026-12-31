"use client";

import { useTranslations } from "next-intl";
import { useWatch, type FieldErrors, type UseFormReturn } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { TzLocationFields, type LocationValue } from "@/components/forms/tz-location";
import type { FormValues } from "./record-form-dialog";

/**
 * The fields a location field fills: its own name holds the region id,
 * the others the district, ward and street ids, and, for records that keep
 * names as text, the ward and street names.
 */
export type LocationTargets = {
  /** The deepest level the record keeps. */
  depth: "district" | "ward" | "street";
  districtField?: string;
  wardField?: string;
  villageField?: string;
  wardNameField?: string;
  villageNameField?: string;
  districtRequired?: boolean;
};

const n = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));

/** Region, district, ward and street from the Tanzania Locations API, as on the farmer form. */
export function LocationField({
  spec,
  form,
  disabled,
}: {
  spec: { name: string; required?: boolean } & LocationTargets;
  form: UseFormReturn<FormValues>;
  disabled: boolean;
}) {
  const t = useTranslations("geo");
  const qc = useQueryClient();
  const keys = { region_id: spec.name, district_id: spec.districtField, ward_id: spec.wardField, village_id: spec.villageField };
  const watched = useWatch({ control: form.control, name: [spec.name, spec.districtField ?? spec.name, spec.wardField ?? spec.name, spec.villageField ?? spec.name, spec.wardNameField ?? spec.name, spec.villageNameField ?? spec.name] });
  const value: LocationValue = {
    region_id: n(watched[0]),
    district_id: spec.districtField ? n(watched[1]) : null,
    ward_id: spec.wardField ? n(watched[2]) : null,
    village_id: spec.villageField ? n(watched[3]) : null,
  };
  // Names typed before the places came from the API, with no link yet.
  const typedWard = spec.wardNameField && !value.ward_id ? String(watched[4] ?? "") : "";
  const typedStreet = spec.villageNameField && !value.village_id ? String(watched[5] ?? "") : "";
  const typed = [typedStreet, typedWard].filter(Boolean).join(", ");

  const errs = form.formState.errors as FieldErrors<FormValues>;
  const errors = {
    region_id: errs[spec.name] as { message?: string } | undefined,
    district_id: spec.districtField ? (errs[spec.districtField] as { message?: string } | undefined) : undefined,
  };

  const nameOf = (level: "ward" | "street", id: number | null) => (id === null ? "" : (qc.getQueryData<{ name: string } | null>(["tz-saved", level, id])?.name ?? ""));

  const onChange = (next: LocationValue) => {
    const opts = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    for (const [k, field] of Object.entries(keys)) {
      if (field) form.setValue(field, next[k as keyof LocationValue] === null ? "" : String(next[k as keyof LocationValue]), opts);
    }
    if (spec.wardNameField) form.setValue(spec.wardNameField, nameOf("ward", next.ward_id), opts);
    if (spec.villageNameField) form.setValue(spec.villageNameField, nameOf("street", next.village_id), opts);
  };

  return (
    <div className="space-y-2">
      <TzLocationFields value={value} onChange={onChange} errors={errors} required={{ region: spec.required, district: spec.districtRequired }} disabled={disabled} depth={spec.depth} />
      {typed ? <p className="text-xs text-muted-foreground">{t("api.typedBefore", { name: typed })}</p> : null}
    </div>
  );
}
