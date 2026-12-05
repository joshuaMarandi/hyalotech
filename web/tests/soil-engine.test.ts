import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculate,
  classify,
  dueDate,
  roundRate,
  valueFor,
  type CropRequirement,
  type Product,
} from "../src/lib/soil/engine.ts";

const req = (r: Partial<CropRequirement> & Pick<CropRequirement, "parameter">): CropRequirement => ({
  unit: "",
  deficient_below: null,
  optimal_min: 0,
  optimal_max: 0,
  apply_nutrient: null,
  apply_deficient: 0,
  apply_low: 0,
  apply_optimal: 0,
  apply_high: 0,
  ...r,
});

const product = (p: Partial<Product> & Pick<Product, "id" | "name" | "stage" | "composition">): Product => ({
  kind: "fertilizer",
  unit: "kg",
  pack_size: 50,
  foliar_rate_per_ha: null,
  is_preferred: false,
  is_active: true,
  ...p,
});

// Maize thresholds of the kind the seed provides (to be confirmed by the agronomist).
const maize: CropRequirement[] = [
  req({ parameter: "ph", unit: "pH", deficient_below: 5.0, optimal_min: 5.8, optimal_max: 7.0, apply_nutrient: "lime", apply_deficient: 2000, apply_low: 1000 }),
  req({ parameter: "nitrogen", unit: "%", deficient_below: 0.1, optimal_min: 0.2, optimal_max: 0.5, apply_nutrient: "n", apply_deficient: 120, apply_low: 90, apply_optimal: 60, apply_high: 30 }),
  req({ parameter: "phosphorus", unit: "mg/kg", deficient_below: 7, optimal_min: 15, optimal_max: 30, apply_nutrient: "p2o5", apply_deficient: 60, apply_low: 40, apply_optimal: 20 }),
  req({ parameter: "potassium", unit: "cmol/kg", deficient_below: 0.2, optimal_min: 0.4, optimal_max: 1.2, apply_nutrient: "k2o", apply_deficient: 60, apply_low: 30 }),
  req({ parameter: "zinc", unit: "mg/kg", deficient_below: 0.5, optimal_min: 1, optimal_max: 3, apply_nutrient: "zn", apply_deficient: 5, apply_low: 3 }),
  req({ parameter: "ec", unit: "dS/m", optimal_min: 0, optimal_max: 2 }),
];

const products: Product[] = [
  product({ id: "lime", name: "Agricultural lime", kind: "lime", stage: "pre_planting", composition: { caco3: 80, ca: 32 } }),
  product({ id: "dap", name: "DAP", stage: "planting", composition: { n: 18, p2o5: 46 } }),
  product({ id: "tsp", name: "TSP", stage: "planting", composition: { p2o5: 46, ca: 13 } }),
  product({ id: "mop", name: "MOP", stage: "planting", composition: { k2o: 60 } }),
  product({ id: "urea", name: "Urea", stage: "top_dressing", composition: { n: 46 } }),
  product({ id: "can", name: "CAN", stage: "top_dressing", composition: { n: 26, ca: 8 } }),
  product({ id: "zn", name: "Zinc foliar", kind: "foliar", stage: "foliar", unit: "l", pack_size: 1, foliar_rate_per_ha: 2, composition: { zn: 7, b: 1 } }),
];

test("classify uses the deficient, optimal min and optimal max thresholds", () => {
  const t = { deficient_below: 7, optimal_min: 15, optimal_max: 30 };
  assert.equal(classify(6.9, t), "deficient");
  assert.equal(classify(7, t), "low");
  assert.equal(classify(15, t), "optimal");
  assert.equal(classify(30, t), "optimal");
  assert.equal(classify(30.1, t), "high");
  assert.equal(classify(1, { deficient_below: null, optimal_min: 2, optimal_max: 3 }), "low");
});

test("valueFor reads micronutrients and ignores missing values", () => {
  assert.equal(valueFor({ micronutrients: { zn: 0.4 } }, "zinc"), 0.4);
  assert.equal(valueFor({ ph: null }, "ph"), null);
  assert.equal(valueFor({}, "boron"), null);
});

test("roundRate rounds up to 5 kg or 0.5 l", () => {
  assert.equal(roundRate(86.9, "kg"), 90);
  assert.equal(roundRate(85, "kg"), 85);
  assert.equal(roundRate(1.2, "l"), 1.5);
});

test("acid, poor soil gets lime, DAP, MOP, split urea and a zinc foliar", () => {
  const out = calculate({
    results: { ph: 4.8, nitrogen_pct: 0.08, phosphorus_mgkg: 5, potassium_cmolkg: 0.15, micronutrients: { zn: 0.3 }, ec_dsm: 0.4 },
    requirements: maize,
    products,
    area_ha: 2,
  });
  assert.deepEqual(out.needs, { lime: 2000, n: 120, p2o5: 60, k2o: 60, zn: 5 });
  const names = out.items.map((i) => `${i.product_name}@${i.day_offset}`);
  assert.deepEqual(names, ["Agricultural lime@-30", "DAP@0", "MOP@0", "Urea@21", "Urea@42", "Zinc foliar@21", "Zinc foliar@35"]);

  const lime = out.items[0];
  assert.equal(lime.rate_per_ha, 2500, "2000 kg CaCO3 at 80% neutralising value");
  assert.equal(lime.total_quantity, 5000);
  assert.equal(lime.packs, 100);

  const dap = out.items[1];
  assert.equal(dap.rate_per_ha, 135, "60 kg P2O5 / 46% = 130.4, rounded up to 135");
  assert.equal(dap.supplies.n, 24.3);

  // DAP nitrogen is credited before top dressing: 120 - 24.3 = 95.7 kg N.
  const urea = out.items.filter((i) => i.product_id === "urea");
  const ureaN = urea.reduce((s, i) => s + (i.supplies.n ?? 0), 0);
  assert.ok(ureaN >= 95.7 && ureaN < 95.7 + 5, `urea supplies ${ureaN} kg N`);
  assert.deepEqual(out.unmet, {});
  assert.equal(out.warnings.length, 0);
});

test("the same input always gives the same plan", () => {
  const input = { results: { ph: 5.5, phosphorus_mgkg: 10, nitrogen_pct: 0.15 }, requirements: maize, products, area_ha: 0.75 };
  assert.deepEqual(calculate(input), calculate(input));
});

test("optimal soil needs only maintenance and no lime", () => {
  const out = calculate({
    results: { ph: 6.3, nitrogen_pct: 0.3, phosphorus_mgkg: 20, potassium_cmolkg: 0.6, micronutrients: { zn: 2 } },
    requirements: maize,
    products,
    area_ha: 1,
  });
  assert.equal(out.needs.lime, undefined);
  assert.deepEqual(out.items.map((i) => i.product_id), ["dap", "urea"]);
  assert.equal(out.items[1].day_offset, 28, "small N need is a single top dressing");
});

test("preferred products are chosen first", () => {
  const out = calculate({
    results: { phosphorus_mgkg: 10 },
    requirements: maize,
    products: products.map((p) => (p.id === "tsp" ? { ...p, is_preferred: true } : p)),
    area_ha: 1,
  });
  assert.equal(out.items[0].product_id, "tsp");
});

test("inactive products are skipped and a missing product is reported", () => {
  const out = calculate({
    results: { potassium_cmolkg: 0.1 },
    requirements: maize,
    products: products.map((p) => (p.id === "mop" ? { ...p, is_active: false } : p)),
    area_ha: 1,
  });
  assert.deepEqual(out.warnings, [
    { code: "missing_value", parameter: "ph" },
    { code: "missing_value", parameter: "nitrogen" },
    { code: "missing_value", parameter: "phosphorus" },
    { code: "missing_value", parameter: "zinc" },
    { code: "missing_value", parameter: "ec" },
    { code: "no_product", nutrient: "k2o" },
  ]);
  assert.deepEqual(out.unmet, { k2o: 60 });
});

test("high salinity is flagged and parameters without requirements are listed", () => {
  const out = calculate({ results: { ec_dsm: 4.2, calcium_cmolkg: 3 }, requirements: maize, products, area_ha: 1 });
  assert.ok(out.warnings.some((w) => w.code === "high" && w.parameter === "ec"));
  assert.ok(out.warnings.some((w) => w.code === "missing_requirement" && w.parameter === "calcium"));
  assert.equal(out.parameters.find((p) => p.parameter === "calcium")?.soil_class, null);
});

test("dueDate adds days across month ends", () => {
  assert.equal(dueDate("2027-01-15", -30), "2026-12-16");
  assert.equal(dueDate("2027-02-20", 21), "2027-03-13");
});
