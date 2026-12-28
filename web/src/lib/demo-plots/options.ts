import { z } from "zod";
import type { FieldSpec, FormValues } from "@/components/shared/crud/record-form-dialog";
import { msg } from "@/lib/validation";

/** Choices of the Demonstration Plot Form; labels live under demo.options.<group>.<value>. */
export const DEMO = {
  status: ["draft", "approved", "established", "in_progress", "harvested", "closed"],
  products: ["hortiplus", "bio_b", "other"],
  siteOwner: ["farmer", "institution", "company"],
  consent: ["written", "recorded"],
  water: ["rainfed", "irrigated"],
  soilType: ["sandy", "loam", "clay", "other"],
  audience: ["farmers", "agro_dealers", "cooperatives", "extension_officers", "partners"],
  partners: ["act", "sido", "udsm", "other"],
  blockKind: ["product", "control"],
  landActivity: ["clearing", "ploughing", "harrowing", "ridging", "bed_making", "liming", "manure_compost", "marking_plots", "other"],
  careActivity: ["weeding", "thinning", "staking", "pruning", "irrigation", "pest_control", "other"],
  plantingMethod: ["direct_sowing", "transplanting"],
  seedTreatment: ["none", "fungicide", "product"],
  applicationStatus: ["planned", "done", "missed", "rescheduled"],
  weather: ["sunny", "cloudy", "rain", "windy"],
  growthStage: ["germination", "vegetative", "flowering", "fruiting", "maturity"],
  expenseCategory: ["seed", "fertilizer_products", "labour", "land_preparation", "transport", "tools", "water_irrigation", "other"],
  photoKind: ["site", "signboard", "consent", "baseline", "planting", "application", "log", "visit", "harvest", "field_day", "receipt"],
} as const;

export const ACRE_M2 = 4046.856;

/** Comparison block types; the first three are controls, the rest treatments. */
export const BLOCK_TYPES = ["negative_control", "farmer_practice", "standard_control", "competitor_treatment", "hyalofert_treatment", "combined_treatment"] as const;

type T = (key: string, values?: Record<string, string | number | Date>) => string;
export const opts = (t: T, group: keyof typeof DEMO) => DEMO[group].map((v) => ({ value: v, label: t(`demo.options.${group}.${v}`) }));

const isNum = (v: string) => v.trim() === "" || Number.isFinite(Number(v.trim().replace(",", ".")));

/** A Zod schema for a field list: required fields, numbers and their bounds. */
export function specSchema(fields: FieldSpec[], bounds: Record<string, [number, number]> = {}): z.ZodType<FormValues> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    if (f.type === "switch") {
      shape[f.name] = z.boolean();
      continue;
    }
    if (f.type === "multi") {
      shape[f.name] = f.required ? z.array(z.string()).min(1, msg("required")) : z.array(z.string());
      continue;
    }
    const max = f.type === "mapping" ? 2_000_000 : f.type === "textarea" ? 2000 : 300;
    let s = z.string().trim().max(max, msg("maxLength", { max }));
    if (f.type === "number" || (f.type === "hidden" && f.name in bounds)) {
      const integer = f.type === "number" && f.integer;
      const [lo, hi] = bounds[f.name] ?? [-1e12, 1e12];
      s = s
        .refine(isNum, msg("number"))
        .refine((v) => v === "" || !integer || Number.isInteger(Number(v)), msg("wholeNumber"))
        .refine((v) => v === "" || !isNum(v) || (Number(v.replace(",", ".")) >= lo && Number(v.replace(",", ".")) <= hi), msg("range")) as unknown as typeof s;
    }
    shape[f.name] = f.required ? s.min(1, msg("required")) : s;
  }
  return z.object(shape) as unknown as z.ZodType<FormValues>;
}

export const num = (v: FormValues[string]) => (typeof v === "string" && v.trim() !== "" ? Number(v.trim().replace(",", ".")) : null);
export const txt = (v: FormValues[string]) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
export const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
export const list = (v: FormValues[string]) => (Array.isArray(v) ? v : []);
