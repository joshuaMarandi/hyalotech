// GENERATED from web/src/lib/soil/engine.ts by scripts/sync-shared.mjs. Do not edit here.
/**
 * Soil classification and the fertilizer, lime and foliar calculator.
 *
 * No imports on purpose: copied verbatim to mobile/src/lib/shared/soil-engine.ts
 * by scripts/sync-shared.mjs; the rule check fails if the copies differ.
 *
 * Deterministic: the same results, crop requirements, products and area always
 * give the same plan. The AI only writes the farmer-facing explanation of a
 * plan computed here; it never decides quantities.
 *
 * Method
 *  1. Each measured parameter is classed against the crop's thresholds:
 *     value < deficient_below -> deficient, < optimal_min -> low,
 *     <= optimal_max -> optimal, otherwise high.
 *  2. The class picks the nutrient need in kg/ha from the requirement row
 *     (apply_deficient / apply_low / apply_optimal / apply_high).
 *  3. Products are chosen in a fixed order, preferred products first:
 *     lime before planting (day -30), a phosphorus fertilizer at planting,
 *     a potassium fertilizer at planting if K is still short, nitrogen top
 *     dressing (split in two above SPLIT_N_ABOVE kg N/ha), and a foliar
 *     product for any remaining Zn, B, Mg or Ca shortfall.
 *  4. Every product line credits all nutrients it supplies, so a compound
 *     fertilizer at planting reduces the N left for top dressing.
 */

export const ENGINE_VERSION = 1;

export const SOIL_PARAMETERS = [
  "ph",
  "organic_matter",
  "nitrogen",
  "phosphorus",
  "potassium",
  "calcium",
  "magnesium",
  "sulphur",
  "zinc",
  "boron",
  "ec",
] as const;
export type SoilParameter = (typeof SOIL_PARAMETERS)[number];

export const NUTRIENTS = ["n", "p2o5", "k2o", "ca", "mg", "s", "zn", "b", "lime"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];

export type SoilClass = "deficient" | "low" | "optimal" | "high";
export type ProductStage = "pre_planting" | "planting" | "top_dressing" | "foliar";

/** Lab values as stored in soil_results (micronutrients in mg/kg). */
export type SoilResultValues = {
  ph?: number | null;
  organic_matter_pct?: number | null;
  nitrogen_pct?: number | null;
  phosphorus_mgkg?: number | null;
  potassium_cmolkg?: number | null;
  calcium_cmolkg?: number | null;
  magnesium_cmolkg?: number | null;
  ec_dsm?: number | null;
  micronutrients?: Partial<Record<"s" | "zn" | "b" | "cu" | "fe" | "mn", number | null>> | null;
};

export type CropRequirement = {
  parameter: SoilParameter;
  unit: string;
  deficient_below: number | null;
  optimal_min: number;
  optimal_max: number;
  apply_nutrient: Nutrient | null;
  apply_deficient: number;
  apply_low: number;
  apply_optimal: number;
  apply_high: number;
};

export type Product = {
  id: string;
  name: string;
  kind: "fertilizer" | "foliar" | "lime" | "organic";
  stage: ProductStage;
  /** Percent by weight; lime products give caco3 (neutralising value). */
  composition: Partial<Record<Nutrient | "caco3", number>>;
  unit: "kg" | "l";
  pack_size: number | null;
  foliar_rate_per_ha: number | null;
  is_preferred: boolean;
  is_active: boolean;
};

export type ParameterResult = {
  parameter: SoilParameter;
  value: number | null;
  unit: string | null;
  soil_class: SoilClass | null;
  optimal_min: number | null;
  optimal_max: number | null;
  deficient_below: number | null;
};

export type PlanItem = {
  product_id: string;
  product_name: string;
  stage: ProductStage;
  /** Days from planting; negative is before planting. */
  day_offset: number;
  rate_per_ha: number;
  unit: "kg" | "l";
  total_quantity: number;
  /** Whole packs needed for the area, when the pack size is known. */
  packs: number | null;
  /** kg of each nutrient supplied per hectare. */
  supplies: Partial<Record<Nutrient, number>>;
  /** Code for how to apply; the UI and explanation turn it into words. */
  method: "broadcast_incorporate" | "band_at_planting" | "side_dress" | "foliar_spray";
};

export type Warning =
  | { code: "missing_value"; parameter: SoilParameter }
  | { code: "missing_requirement"; parameter: SoilParameter }
  | { code: "no_product"; nutrient: Nutrient }
  | { code: "unmet"; nutrient: Nutrient; kg_per_ha: number }
  | { code: "high"; parameter: SoilParameter };

export type EngineInput = {
  results: SoilResultValues;
  requirements: CropRequirement[];
  products: Product[];
  area_ha: number;
};

export type EngineOutput = {
  version: number;
  area_ha: number;
  parameters: ParameterResult[];
  /** kg/ha needed per nutrient (lime as kg CaCO3/ha). */
  needs: Partial<Record<Nutrient, number>>;
  /** kg/ha still short after the plan. */
  unmet: Partial<Record<Nutrient, number>>;
  items: PlanItem[];
  warnings: Warning[];
};

export const SPLIT_N_ABOVE = 60;
const FOLIAR_NUTRIENTS: Nutrient[] = ["zn", "b", "mg", "ca"];

/** The lab value for a parameter, or null when it was not measured. */
export function valueFor(results: SoilResultValues, parameter: SoilParameter): number | null {
  const m = results.micronutrients ?? {};
  const v = {
    ph: results.ph,
    organic_matter: results.organic_matter_pct,
    nitrogen: results.nitrogen_pct,
    phosphorus: results.phosphorus_mgkg,
    potassium: results.potassium_cmolkg,
    calcium: results.calcium_cmolkg,
    magnesium: results.magnesium_cmolkg,
    sulphur: m.s,
    zinc: m.zn,
    boron: m.b,
    ec: results.ec_dsm,
  }[parameter];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function classify(value: number, req: Pick<CropRequirement, "deficient_below" | "optimal_min" | "optimal_max">): SoilClass {
  if (req.deficient_below !== null && value < req.deficient_below) return "deficient";
  if (value < req.optimal_min) return "low";
  if (value <= req.optimal_max) return "optimal";
  return "high";
}

export function needFor(req: CropRequirement, soilClass: SoilClass): number {
  return { deficient: req.apply_deficient, low: req.apply_low, optimal: req.apply_optimal, high: req.apply_high }[soilClass];
}

/** Rounds a rate to a practical step: 5 kg (or 0.5 l) per hectare. */
export function roundRate(rate: number, unit: "kg" | "l"): number {
  const step = unit === "l" ? 0.5 : 5;
  return Math.ceil(rate / step - 1e-9) * step;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Products for a stage that contain the nutrient, preferred first, then richest. */
function candidates(products: Product[], stage: ProductStage | ProductStage[], nutrient: Nutrient | "caco3"): Product[] {
  const stages = Array.isArray(stage) ? stage : [stage];
  return products
    .filter((p) => p.is_active && stages.includes(p.stage) && (p.composition[nutrient] ?? 0) > 0)
    .sort(
      (a, b) =>
        Number(b.is_preferred) - Number(a.is_preferred) ||
        (b.composition[nutrient] ?? 0) - (a.composition[nutrient] ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

export function calculate(input: EngineInput): EngineOutput {
  const { results, requirements, products, area_ha } = input;
  const warnings: Warning[] = [];
  const parameters: ParameterResult[] = [];
  const needs: Partial<Record<Nutrient, number>> = {};
  const byParam = new Map(requirements.map((r) => [r.parameter, r]));

  for (const parameter of SOIL_PARAMETERS) {
    const value = valueFor(results, parameter);
    const req = byParam.get(parameter);
    if (value === null) {
      if (req) warnings.push({ code: "missing_value", parameter });
      continue;
    }
    if (!req) {
      warnings.push({ code: "missing_requirement", parameter });
      parameters.push({ parameter, value, unit: null, soil_class: null, optimal_min: null, optimal_max: null, deficient_below: null });
      continue;
    }
    const soil_class = classify(value, req);
    parameters.push({
      parameter,
      value,
      unit: req.unit,
      soil_class,
      optimal_min: req.optimal_min,
      optimal_max: req.optimal_max,
      deficient_below: req.deficient_below,
    });
    if (soil_class === "high" && (parameter === "ec" || parameter === "ph")) warnings.push({ code: "high", parameter });
    if (req.apply_nutrient) {
      const kg = needFor(req, soil_class);
      if (kg > 0) needs[req.apply_nutrient] = Math.max(needs[req.apply_nutrient] ?? 0, kg);
    }
  }

  const remaining: Partial<Record<Nutrient, number>> = { ...needs };
  const items: PlanItem[] = [];

  const add = (p: Product, rawRate: number, day_offset: number, method: PlanItem["method"]) => {
    const rate_per_ha = roundRate(rawRate, p.unit);
    if (rate_per_ha <= 0) return;
    const supplies: Partial<Record<Nutrient, number>> = {};
    for (const n of NUTRIENTS) {
      const pct = n === "lime" ? p.composition.caco3 : p.composition[n];
      if (!pct) continue;
      const kg = round2((rate_per_ha * pct) / 100);
      supplies[n] = kg;
      if (remaining[n] !== undefined) remaining[n] = Math.max(0, round2((remaining[n] ?? 0) - kg));
    }
    const total_quantity = round2(rate_per_ha * area_ha);
    items.push({
      product_id: p.id,
      product_name: p.name,
      stage: p.stage,
      day_offset,
      rate_per_ha,
      unit: p.unit,
      total_quantity,
      packs: p.pack_size ? Math.ceil(total_quantity / p.pack_size - 1e-9) : null,
      supplies,
      method,
    });
  };

  // 1. Lime before planting.
  if ((remaining.lime ?? 0) > 0) {
    const lime = candidates(products, "pre_planting", "caco3")[0];
    if (lime) add(lime, ((remaining.lime ?? 0) * 100) / (lime.composition.caco3 ?? 100), -30, "broadcast_incorporate");
    else warnings.push({ code: "no_product", nutrient: "lime" });
  }

  // 2. Phosphorus at planting (compound products also supply N, K, S...).
  if ((remaining.p2o5 ?? 0) > 0) {
    const p = candidates(products, "planting", "p2o5")[0];
    if (p) add(p, ((remaining.p2o5 ?? 0) * 100) / (p.composition.p2o5 ?? 100), 0, "band_at_planting");
    else warnings.push({ code: "no_product", nutrient: "p2o5" });
  }

  // 3. Potassium still short at planting.
  if ((remaining.k2o ?? 0) > 0) {
    const k = candidates(products, "planting", "k2o")[0];
    if (k) add(k, ((remaining.k2o ?? 0) * 100) / (k.composition.k2o ?? 100), 0, "band_at_planting");
    else warnings.push({ code: "no_product", nutrient: "k2o" });
  }

  // 4. Nitrogen top dressing, split when large.
  if ((remaining.n ?? 0) > 0) {
    const n = candidates(products, "top_dressing", "n")[0];
    if (n) {
      const total = remaining.n ?? 0;
      const pct = n.composition.n ?? 100;
      if (total > SPLIT_N_ABOVE) {
        add(n, ((total / 2) * 100) / pct, 21, "side_dress");
        add(n, ((remaining.n ?? 0) * 100) / pct, 42, "side_dress");
      } else {
        add(n, (total * 100) / pct, 28, "side_dress");
      }
    } else warnings.push({ code: "no_product", nutrient: "n" });
  }

  // 5. Foliar for micronutrients and secondary nutrients: label rate, two
  // sprays. A foliar programme corrects a shortfall at label rate rather than
  // kg for kg, so every foliar nutrient the product carries counts as covered.
  for (const nutrient of FOLIAR_NUTRIENTS) {
    if ((remaining[nutrient] ?? 0) <= 0) continue;
    const f = candidates(products, "foliar", nutrient).find((p) => (p.foliar_rate_per_ha ?? 0) > 0);
    if (!f || !f.foliar_rate_per_ha) {
      warnings.push({ code: "no_product", nutrient });
      continue;
    }
    add(f, f.foliar_rate_per_ha, 21, "foliar_spray");
    add(f, f.foliar_rate_per_ha, 35, "foliar_spray");
    for (const covered of FOLIAR_NUTRIENTS) if ((f.composition[covered] ?? 0) > 0) remaining[covered] = 0;
  }

  const unmet: Partial<Record<Nutrient, number>> = {};
  for (const [k, v] of Object.entries(remaining) as [Nutrient, number][]) {
    if (v > 0.5) {
      unmet[k] = round2(v);
      if (!warnings.some((w) => w.code === "no_product" && w.nutrient === k)) warnings.push({ code: "unmet", nutrient: k, kg_per_ha: round2(v) });
    }
  }

  return { version: ENGINE_VERSION, area_ha, parameters, needs, unmet, items, warnings };
}

/** Calendar date for a plan line: planting date (YYYY-MM-DD) plus the offset. */
export function dueDate(planting_date: string, day_offset: number): string {
  const d = new Date(`${planting_date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + day_offset);
  return d.toISOString().slice(0, 10);
}
