/**
 * Fertilizer programme calculator: the "Agronomic Report Guidance" of the
 * client's soil test workbook, as configurable rules per crop
 * (crop_programmes, programme_requirements, programme_steps).
 *
 * No imports on purpose, so the Android app can use a verbatim copy.
 *
 * 1. Soil kg/acre = ppm x soil volume (m3/acre) x bulk density / 1000.
 * 2. Requirement (kg/acre) per nutrient =
 *      per_t_yield x yield goal (t/acre) + constant - soil_factor x soil kg/acre.
 * 3. Step rates (kg/acre):
 *      fixed                 the rate typed in the step
 *      share_of_requirement  share x requirement / nutrient %
 *      fill_gap              (requirement - supplied so far) / nutrient %
 *      share_of_gap          share x (requirement - supplied so far) / nutrient %
 *    "Supplied so far" counts steps that are in the balance and already
 *    worked out: fixed and share_of_requirement steps first, then the gap
 *    steps in calc_order. Rates round up to the step's decimals, as ROUNDUP
 *    does in the workbook.
 * 4. Nutrient balance counts only steps in the balance (mineral fertilizer);
 *    manure and lime are shown separately.
 * 5. Totals for the area = rate x acres; bags = total / bag size, rounded up.
 */

export const PROGRAMME_NUTRIENTS = ["n", "p2o5", "k2o", "s", "mg", "ca", "b", "zn"] as const;
export type ProgrammeNutrient = (typeof PROGRAMME_NUTRIENTS)[number];
export type StepMethod = "fixed" | "fill_gap" | "share_of_gap" | "share_of_requirement" | "none";

export type ProgrammeProduct = {
  id: string;
  name: string;
  /** Percent by weight. */
  composition: Partial<Record<ProgrammeNutrient, number>>;
  pack_size: number | null;
  confirm_status: "confirmed" | "confirm" | "assumed";
};

export type ProgrammeRequirement = {
  nutrient: ProgrammeNutrient;
  per_t_yield: number;
  constant: number;
  soil_parameter: string | null;
  soil_factor: number;
};

export type ProgrammeStep = {
  id: string;
  position: number;
  stage: string;
  timing: string | null;
  dap_from: number | null;
  dap_to: number | null;
  product_id: string | null;
  method: StepMethod;
  nutrient: ProgrammeNutrient | null;
  share: number | null;
  fixed_rate: number | null;
  decimals: number;
  calc_order: number;
  in_balance: boolean;
  how_to_apply: string | null;
};

export type ProgrammeInput = {
  yield_goal_t_acre: number;
  soil_volume_m3_acre: number;
  bulk_density: number;
  acres: number;
  /** Measured values in ppm by parameter code. Missing means not measured. */
  soil_ppm: Record<string, number | null | undefined>;
  requirements: ProgrammeRequirement[];
  steps: ProgrammeStep[];
  products: ProgrammeProduct[];
};

export type Contribution = Record<ProgrammeNutrient, number>;

export type ProgrammeLine = {
  step: ProgrammeStep;
  product: ProgrammeProduct | null;
  /** kg/acre; null for scouting and harvest rows. */
  rate: number | null;
  contribution: Contribution;
  total_kg: number | null;
  bags: number | null;
  /** The product has no content of the nutrient this step fills. */
  missing_composition: boolean;
};

export type BalanceRow = {
  nutrient: ProgrammeNutrient;
  requirement: number;
  supplied: number;
  balance: number;
  status: "met" | "short";
  /** Supplied by steps outside the balance (manure), shown but not counted. */
  extra: number;
};

export type ShoppingRow = {
  product: ProgrammeProduct;
  stages: string[];
  total_kg: number;
  bag_size: number | null;
  bags: number | null;
};

export type ProgrammeOutput = {
  kg_per_acre_per_ppm: number;
  soil_kg_acre: Record<string, number>;
  requirements: Record<ProgrammeNutrient, number>;
  lines: ProgrammeLine[];
  totals: Contribution;
  balance: BalanceRow[];
  shopping: ShoppingRow[];
  /** Products used that are still marked CONFIRM or assumed in the library. */
  unconfirmed: ProgrammeProduct[];
};

const zero = (): Contribution => ({ n: 0, p2o5: 0, k2o: 0, s: 0, mg: 0, ca: 0, b: 0, zn: 0 });

/** ROUNDUP to a number of decimals, with a guard against floating point noise. */
export function roundUp(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.ceil(Number((value * f).toFixed(6))) / f;
}

export function calculateProgramme(input: ProgrammeInput): ProgrammeOutput {
  const factor = (input.soil_volume_m3_acre * input.bulk_density) / 1000;
  const soil_kg_acre: Record<string, number> = {};
  for (const [code, ppm] of Object.entries(input.soil_ppm)) {
    if (typeof ppm === "number" && Number.isFinite(ppm)) soil_kg_acre[code] = ppm * factor;
  }

  const requirements = zero();
  for (const r of input.requirements) {
    const soil = r.soil_parameter ? (soil_kg_acre[r.soil_parameter] ?? 0) : 0;
    requirements[r.nutrient] = r.per_t_yield * input.yield_goal_t_acre + r.constant - r.soil_factor * soil;
  }

  const products = new Map(input.products.map((p) => [p.id, p]));
  const ordered = [...input.steps].sort((a, b) => a.position - b.position);
  const lines = new Map<string, ProgrammeLine>();
  const supplied = zero();

  const contributionOf = (product: ProgrammeProduct | null, rate: number | null): Contribution => {
    const c = zero();
    if (!product || rate === null) return c;
    for (const n of PROGRAMME_NUTRIENTS) c[n] = (rate * (product.composition[n] ?? 0)) / 100;
    return c;
  };
  const record = (step: ProgrammeStep, rate: number | null, missing = false) => {
    const product = step.product_id ? (products.get(step.product_id) ?? null) : null;
    const contribution = contributionOf(product, rate);
    if (step.in_balance) for (const n of PROGRAMME_NUTRIENTS) supplied[n] += contribution[n];
    const total_kg = rate === null ? null : rate * input.acres;
    const bags = total_kg !== null && product?.pack_size ? Math.ceil(Number((total_kg / product.pack_size).toFixed(6))) : null;
    lines.set(step.id, { step, product, rate, contribution, total_kg, bags, missing_composition: missing });
  };
  const percent = (step: ProgrammeStep) => {
    const product = step.product_id ? products.get(step.product_id) : undefined;
    return step.nutrient && product ? (product.composition[step.nutrient] ?? 0) : 0;
  };

  // Steps that do not depend on others.
  for (const step of ordered) {
    if (step.method === "none") record(step, null);
    else if (step.method === "fixed") record(step, step.fixed_rate ?? 0);
    else if (step.method === "share_of_requirement") {
      const pct = percent(step);
      if (pct <= 0) record(step, null, true);
      else record(step, roundUp((Math.max(0, requirements[step.nutrient!]) * (step.share ?? 1) * 100) / pct, step.decimals));
    }
  }
  // Gap steps in calculation order.
  const gapSteps = ordered.filter((s) => s.method === "fill_gap" || s.method === "share_of_gap").sort((a, b) => a.calc_order - b.calc_order || a.position - b.position);
  for (const step of gapSteps) {
    const pct = percent(step);
    if (pct <= 0) {
      record(step, null, true);
      continue;
    }
    const gap = Math.max(0, requirements[step.nutrient!] - supplied[step.nutrient!]);
    const share = step.method === "share_of_gap" ? (step.share ?? 1) : 1;
    record(step, roundUp((gap * share * 100) / pct, step.decimals));
  }

  const lineList = ordered.map((s) => lines.get(s.id)!);
  const totals = zero();
  const extra = zero();
  for (const l of lineList) {
    for (const n of PROGRAMME_NUTRIENTS) {
      totals[n] += l.contribution[n];
      if (!l.step.in_balance) extra[n] += l.contribution[n];
    }
  }

  const balanceNutrients = input.requirements.map((r) => r.nutrient);
  const balance: BalanceRow[] = PROGRAMME_NUTRIENTS.filter((n) => balanceNutrients.includes(n)).map((n) => {
    const b = supplied[n] - requirements[n];
    return { nutrient: n, requirement: requirements[n], supplied: supplied[n], balance: b, status: b >= -1e-9 ? "met" : "short", extra: extra[n] };
  });

  const shoppingMap = new Map<string, ShoppingRow>();
  for (const l of lineList) {
    if (!l.product || l.total_kg === null || l.total_kg <= 0) continue;
    const row = shoppingMap.get(l.product.id) ?? { product: l.product, stages: [], total_kg: 0, bag_size: l.product.pack_size, bags: null };
    row.total_kg += l.total_kg;
    if (!row.stages.includes(l.step.stage)) row.stages.push(l.step.stage);
    shoppingMap.set(l.product.id, row);
  }
  const shopping = [...shoppingMap.values()].map((r) => ({
    ...r,
    bags: r.bag_size ? Math.ceil(Number((r.total_kg / r.bag_size).toFixed(6))) : null,
  }));

  const unconfirmed = shopping.map((r) => r.product).filter((p) => p.confirm_status !== "confirmed");

  return { kg_per_acre_per_ppm: factor, soil_kg_acre, requirements, lines: lineList, totals, balance, shopping, unconfirmed };
}
