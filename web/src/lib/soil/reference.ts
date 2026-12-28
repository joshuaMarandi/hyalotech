/**
 * Classifies lab results with the soil test configuration references
 * (Settings > Soil test configuration references).
 *
 * No imports on purpose, so the Android app can use a verbatim copy.
 *
 * A reference row has ordered bands. A value falls in the first band whose
 * upper limit it does not pass (below it, or equal when upper_inclusive);
 * the last band has no upper limit. Bands carry one of the five levels, or
 * their own label (pH classes, EC, C/N, ESP).
 */

export const REF_LEVELS = ["very_low", "low", "moderate", "high", "very_high"] as const;
export type RefLevel = (typeof REF_LEVELS)[number];
export type TextureClass = "clayey" | "loamy" | "sandy";

export type RefBand = {
  position: number;
  level: RefLevel | null;
  label_en: string | null;
  label_sw: string | null;
  range_text: string;
  upper: number | null;
  upper_inclusive: boolean;
};

export type SoilReference = {
  id: number;
  parameter_code: string | null;
  derive: "c_n_ratio" | "esp" | null;
  name_en: string;
  name_sw: string;
  unit: string;
  test_method: string | null;
  variant_kind: "texture" | "method" | null;
  texture_class: TextureClass | null;
  is_default: boolean;
  convert_factor: number;
  display_order: number;
  is_active: boolean;
  notes: string | null;
  source: string | null;
  bands: RefBand[];
};

export type Classified = {
  reference: SoilReference;
  /** Value in the reference's unit. */
  value: number;
  band: RefBand;
  bandIndex: number;
};

/** USDA texture classes grouped as the reference groups them. */
const TEXTURE_GROUP: Record<string, TextureClass> = {
  clay: "clayey",
  silty_clay: "clayey",
  sandy_clay: "clayey",
  loam: "loamy",
  silt_loam: "loamy",
  silt: "loamy",
  clay_loam: "loamy",
  silty_clay_loam: "loamy",
  sandy_clay_loam: "loamy",
  sand: "sandy",
  loamy_sand: "sandy",
  sandy_loam: "sandy",
};

export function textureClassOf(texture: string | null | undefined): TextureClass | null {
  if (!texture) return null;
  return TEXTURE_GROUP[texture.trim().toLowerCase().replace(/\s+/g, "_")] ?? null;
}

/**
 * The row to use for a parameter: the one for the soil's texture when the
 * rows depend on texture, the one for the chosen method when they depend on
 * method, else the default row.
 */
export function pickReference(
  refs: SoilReference[],
  key: { parameter_code?: string | null; derive?: string | null },
  ctx: { texture?: TextureClass | null; method?: string | null } = {},
): SoilReference | null {
  const rows = refs
    .filter((r) => r.is_active && r.bands.length >= 2)
    .filter((r) => (key.derive ? r.derive === key.derive : r.parameter_code === key.parameter_code && !r.derive))
    .sort((a, b) => a.display_order - b.display_order || a.id - b.id);
  if (!rows.length) return null;
  if (ctx.texture) {
    const byTexture = rows.find((r) => r.variant_kind === "texture" && r.texture_class === ctx.texture);
    if (byTexture) return byTexture;
  }
  if (ctx.method) {
    const m = ctx.method.trim().toLowerCase();
    const byMethod = rows.find((r) => r.variant_kind === "method" && (r.test_method ?? "").trim().toLowerCase() === m);
    if (byMethod) return byMethod;
  }
  return rows.find((r) => r.is_default) ?? rows[0];
}

/** The band a value (already in the reference's unit) falls in. */
export function bandFor(value: number, bands: RefBand[]): number {
  const sorted = [...bands].sort((a, b) => a.position - b.position);
  for (let i = 0; i < sorted.length - 1; i++) {
    const u = sorted[i].upper;
    if (u === null) continue;
    if (value < u || (sorted[i].upper_inclusive && value === u)) return i;
  }
  return sorted.length - 1;
}

/** Classifies a lab value (in the parameter's own unit). */
export function classify(labValue: number | null | undefined, ref: SoilReference | null): Classified | null {
  if (!ref || labValue === null || labValue === undefined || !Number.isFinite(labValue)) return null;
  const value = labValue * (Number(ref.convert_factor) || 1);
  const bands = [...ref.bands].sort((a, b) => a.position - b.position);
  const bandIndex = bandFor(value, bands);
  return { reference: ref, value, band: bands[bandIndex], bandIndex };
}

/**
 * Values worked out from others: C/N = organic carbon % / total N %, and
 * ESP = exchangeable Na / CEC x 100 (both in cmol(+)/kg). Uses the
 * conversion factors of the references, so units follow the settings.
 */
export function deriveValues(values: Record<string, number | null | undefined>, refs: SoilReference[], ctx: { texture?: TextureClass | null } = {}) {
  const inRefUnit = (code: string) => {
    const v = values[code];
    if (v === null || v === undefined || !Number.isFinite(v)) return null;
    const ref = pickReference(refs, { parameter_code: code }, ctx);
    return v * (ref ? Number(ref.convert_factor) || 1 : 1);
  };
  const oc = inRefUnit("organic_carbon");
  const n = inRefUnit("total_nitrogen");
  const na = inRefUnit("sodium");
  const cec = inRefUnit("cec");
  return {
    c_n_ratio: oc !== null && n !== null && n > 0 ? Math.round((oc / n) * 10) / 10 : null,
    esp: na !== null && cec !== null && cec > 0 ? Math.round((na / cec) * 1000) / 10 : null,
  };
}

/** Where to draw the marker across the bands, 0 to 1 (each band gets the same width). */
export function bandPosition(c: Classified): number {
  const bands = [...c.reference.bands].sort((a, b) => a.position - b.position);
  const i = c.bandIndex;
  const lower = i === 0 ? null : bands[i - 1].upper;
  const upper = bands[i].upper;
  let within = 0.5;
  if (lower !== null && upper !== null && upper > lower) within = (c.value - lower) / (upper - lower);
  else if (lower === null && upper !== null && upper > 0) within = Math.max(0, Math.min(1, c.value / upper));
  else if (upper === null && lower !== null && lower > 0) within = Math.max(0, Math.min(1, (c.value - lower) / lower));
  return (i + Math.max(0.05, Math.min(0.95, within))) / bands.length;
}
