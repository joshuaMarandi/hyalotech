"use client";

import { useTranslations } from "next-intl";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useDistricts, useRegions, useVillages, useWards } from "@/hooks/use-reference";
import type { FieldError } from "react-hook-form";

export type LocationValue = {
  region_id: number | null;
  district_id: number | null;
  ward_id: number | null;
  village_id: number | null;
};

const NONE = "__none__";

/** Cascading region, district, ward, village selects. Changing a level clears the levels below. */
export function LocationFields({
  value,
  onChange,
  errors,
  required = { region: true, district: true },
  disabled,
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors?: Partial<Record<keyof LocationValue, FieldError | undefined>>;
  required?: { region?: boolean; district?: boolean };
  disabled?: boolean;
}) {
  const t = useTranslations("geo");
  const regions = useRegions();
  const districts = useDistricts(value.region_id);
  const wards = useWards(value.district_id);
  const villages = useVillages(value.ward_id);

  const level = (
    key: keyof LocationValue,
    label: string,
    options: { id: number; name: string }[] | undefined,
    onPick: (id: number | null) => LocationValue,
    isRequired: boolean,
    enabled: boolean,
  ) => (
    <Field data-invalid={Boolean(errors?.[key])}>
      <FieldLabel htmlFor={`loc-${key}`}>
        {label}
        {isRequired ? " *" : ""}
      </FieldLabel>
      <Select
        value={value[key] ? String(value[key]) : NONE}
        onValueChange={(v) => onChange(onPick(v === NONE ? null : Number(v)))}
        disabled={disabled || !enabled}
      >
        <SelectTrigger id={`loc-${key}`} className="w-full" aria-invalid={Boolean(errors?.[key])}>
          <SelectValue placeholder={t("select")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("select")}</SelectItem>
          {(options ?? []).map((o) => (
            <SelectItem key={o.id} value={String(o.id)}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FormFieldError error={errors?.[key]} />
    </Field>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {level("region_id", t("region"), regions.data, (id) => ({ region_id: id, district_id: null, ward_id: null, village_id: null }), Boolean(required.region), true)}
      {level("district_id", t("district"), districts.data, (id) => ({ ...value, district_id: id, ward_id: null, village_id: null }), Boolean(required.district), Boolean(value.region_id))}
      {level("ward_id", t("ward"), wards.data, (id) => ({ ...value, ward_id: id, village_id: null }), false, Boolean(value.district_id))}
      {level("village_id", t("village"), villages.data, (id) => ({ ...value, village_id: id }), false, Boolean(value.ward_id))}
    </div>
  );
}
