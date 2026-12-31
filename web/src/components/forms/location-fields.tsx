"use client";

import type { FieldError } from "react-hook-form";
import { TzLocationFields, type LocationValue } from "./tz-location";

export type { LocationValue };

/**
 * Region, district, ward and street, from the Tanzania Locations API (see
 * tz-location.tsx). The form still holds the app's ids for each level.
 */
export function LocationFields(props: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors?: Partial<Record<keyof LocationValue, FieldError | undefined>>;
  required?: { region?: boolean; district?: boolean };
  disabled?: boolean;
}) {
  return <TzLocationFields {...props} />;
}
