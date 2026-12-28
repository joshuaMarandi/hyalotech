/**
 * Recommendations worked out from the classified lab results and the crop
 * requirements (Parameter, Unit, Min, Max). Nothing here is typed by hand.
 *
 * No imports on purpose, so the Android app can use a verbatim copy.
 *
 *   * Requirement in kg/ha or kg/acre: what the soil already holds
 *     (lab mg/kg x the report's kg/acre per ppm) is taken from the crop's
 *     Min and Max, giving the amount to apply.
 *   * Requirement in the parameter's own unit (or the reference's unit):
 *     the value is compared with Min and Max.
 *   * Other units cannot be compared and are listed as such.
 */

export const KG_HA_PER_KG_ACRE = 2.4710538;

export type RequirementInput = {
  parameter_code: string;
  name: string;
  unit: string;
  min: number | null;
  max: number | null;
  notes: string | null;
};

export type ValueInput = {
  /** Lab value in the parameter's unit. */
  value: number | null;
  unit: string;
  /** Soil content in kg/acre (nutrients only). */
  kg_acre: number | null;
  /** Value and unit in the reference row's unit, when there is one. */
  ref_value: number | null;
  ref_unit: string | null;
  class_label: string | null;
};

export type RecLine = {
  parameter_code: string;
  name: string;
  unit: string;
  min: number | null;
  max: number | null;
  notes: string | null;
  measured: number | null;
  class_label: string | null;
  /** apply: add between apply_min and apply_max (in `unit`); raise / lower: outside the range; ok: inside. */
  action: "apply" | "raise" | "lower" | "ok" | "not_measured" | "no_range" | "unit_mismatch";
  apply_min: number | null;
  apply_max: number | null;
};

const norm = (u: string | null | undefined) => (u ?? "").trim().toLowerCase().replace(/\s+/g, "").replace("cmol(+)/kg", "cmol/kg").replace("ppm", "mg/kg");

export function recommend(reqs: RequirementInput[], values: Record<string, ValueInput | undefined>): RecLine[] {
  return reqs.map((r) => {
    const v = values[r.parameter_code];
    const base = { parameter_code: r.parameter_code, name: r.name, unit: r.unit, min: r.min, max: r.max, notes: r.notes, class_label: v?.class_label ?? null, apply_min: null, apply_max: null };
    if (r.min === null && r.max === null) return { ...base, measured: v?.value ?? null, action: "no_range" as const };
    if (!v || v.value === null) return { ...base, measured: null, action: "not_measured" as const };
    const unit = norm(r.unit);
    if (unit === "kg/ha" || unit === "kg/acre") {
      if (v.kg_acre === null) return { ...base, measured: null, action: "unit_mismatch" as const };
      const supply = unit === "kg/ha" ? v.kg_acre * KG_HA_PER_KG_ACRE : v.kg_acre;
      const lo = r.min ?? r.max!;
      const hi = r.max ?? r.min!;
      if (supply >= lo) return { ...base, measured: supply, action: supply > hi ? ("lower" as const) : ("ok" as const) };
      return { ...base, measured: supply, action: "apply" as const, apply_min: Math.max(0, lo - supply), apply_max: Math.max(0, hi - supply) };
    }
    let measured: number | null = null;
    if (unit === norm(v.unit)) measured = v.value;
    else if (v.ref_value !== null && unit === norm(v.ref_unit)) measured = v.ref_value;
    if (measured === null) return { ...base, measured: v.value, action: "unit_mismatch" as const };
    if (r.min !== null && measured < r.min) return { ...base, measured, action: "raise" as const };
    if (r.max !== null && measured > r.max) return { ...base, measured, action: "lower" as const };
    return { ...base, measured, action: "ok" as const };
  });
}
