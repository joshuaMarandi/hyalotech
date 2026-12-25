import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateProgramme, roundUp, type ProgrammeProduct, type ProgrammeStep } from "../src/lib/soil/programme.ts";
import { markerPosition, rate, rateForLevel } from "../src/lib/soil/rating.ts";

// The workbook's sample: sunflower, 1.8 t/acre, 500 acres, soil N 39.4, P 6.4, K 47.9 ppm.
const products: ProgrammeProduct[] = [
  { id: "lime", name: "Agricultural lime", composition: { ca: 21 }, pack_size: 50, confirm_status: "assumed" },
  { id: "manure", name: "Organic manure / compost", composition: { n: 1.5, p2o5: 1, k2o: 1.5 }, pack_size: 50, confirm_status: "assumed" },
  { id: "dap", name: "DAP (18-46-0)", composition: { n: 18, p2o5: 46 }, pack_size: 50, confirm_status: "confirmed" },
  { id: "znso4", name: "Zinc sulphate heptahydrate (21% Zn)", composition: { s: 11, zn: 21 }, pack_size: 25, confirm_status: "confirmed" },
  { id: "urea", name: "Urea (46-0-0)", composition: { n: 46 }, pack_size: 50, confirm_status: "confirmed" },
  { id: "hortiplus", name: "Hortiplus NPK 12-11-18 +Mg,S,Zn", composition: { n: 12, p2o5: 11, k2o: 18, s: 5, mg: 4, zn: 0.02 }, pack_size: 25, confirm_status: "confirm" },
  { id: "borax", name: "Borax (11% B)", composition: { b: 11 }, pack_size: 25, confirm_status: "confirmed" },
  { id: "as", name: "Ammonium Sulphate (21%N, 24%S)", composition: { n: 21, s: 24 }, pack_size: 50, confirm_status: "confirmed" },
];

const step = (position: number, stage: string, product_id: string | null, method: ProgrammeStep["method"], extra: Partial<ProgrammeStep> = {}): ProgrammeStep => ({
  id: `s${position}`,
  position,
  stage,
  timing: null,
  dap_from: null,
  dap_to: null,
  product_id,
  method,
  nutrient: null,
  share: null,
  fixed_rate: null,
  decimals: 0,
  calc_order: 0,
  in_balance: true,
  how_to_apply: null,
  ...extra,
});

const steps: ProgrammeStep[] = [
  step(1, "pre_planting", "lime", "fixed", { fixed_rate: 500, in_balance: false }),
  step(2, "planting", "manure", "fixed", { fixed_rate: 800, in_balance: false }),
  step(3, "planting", "dap", "fill_gap", { nutrient: "p2o5", calc_order: 20 }),
  step(4, "planting", "znso4", "share_of_gap", { nutrient: "zn", share: 0.85, decimals: 1, calc_order: 50 }),
  step(5, "top_dressing", "urea", "fill_gap", { nutrient: "n", calc_order: 30 }),
  step(6, "pre_flowering", "hortiplus", "fixed", { fixed_rate: 150 }),
  step(7, "pre_flowering", "borax", "share_of_requirement", { nutrient: "b", share: 0.5, decimals: 1, calc_order: 10 }),
  step(8, "pre_flowering", "as", "fill_gap", { nutrient: "s", decimals: 1, calc_order: 60 }),
  step(9, "early_flowering", "hortiplus", "fixed", { fixed_rate: 15 }),
  step(10, "flowering_fruiting", "borax", "share_of_requirement", { nutrient: "b", share: 0.5, decimals: 1, calc_order: 10 }),
  step(11, "flowering_fruiting", "znso4", "share_of_gap", { nutrient: "zn", share: 0.15, decimals: 1, calc_order: 40 }),
  step(12, "scouting", null, "none", { in_balance: false }),
  step(13, "harvest", null, "none", { in_balance: false }),
];

const out = calculateProgramme({
  yield_goal_t_acre: 1.8,
  soil_volume_m3_acre: 735,
  bulk_density: 1.3,
  acres: 500,
  soil_ppm: { total_nitrogen: 39.4, total_phosphorus: 6.4, total_potassium: 47.9 },
  requirements: [
    { nutrient: "n", per_t_yield: 50, constant: 13.7, soil_parameter: "total_nitrogen", soil_factor: 1 },
    { nutrient: "p2o5", per_t_yield: 0, constant: 42.2, soil_parameter: null, soil_factor: 1 },
    { nutrient: "k2o", per_t_yield: 0, constant: 81.46, soil_parameter: "total_potassium", soil_factor: 1 },
    { nutrient: "s", per_t_yield: 0, constant: 13, soil_parameter: null, soil_factor: 1 },
    { nutrient: "b", per_t_yield: 0, constant: 0.6, soil_parameter: null, soil_factor: 1 },
    { nutrient: "zn", per_t_yield: 0, constant: 1.1, soil_parameter: null, soil_factor: 1 },
    { nutrient: "mg", per_t_yield: 0, constant: 2.2, soil_parameter: null, soil_factor: 1 },
  ],
  steps,
  products,
});

const rateOf = (position: number) => out.lines.find((l) => l.step.position === position)?.rate;
const close = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

test("workbook sample: conversion and requirements", () => {
  close(out.kg_per_acre_per_ppm, 0.9555, 1e-9, "kg/acre per ppm");
  close(out.requirements.n, 66.053, 0.001, "N requirement");
  close(out.requirements.p2o5, 42.2, 1e-9, "P2O5 requirement");
  close(out.requirements.k2o, 35.69, 0.01, "K2O requirement");
});

test("workbook sample: rates match the test case", () => {
  assert.equal(rateOf(1), 500, "lime");
  assert.equal(rateOf(2), 800, "manure");
  assert.equal(rateOf(3), 53, "DAP");
  assert.equal(rateOf(4), 3.7, "zinc sulphate at planting");
  assert.equal(rateOf(5), 80, "urea");
  assert.equal(rateOf(6), 150, "Hortiplus 1");
  assert.equal(rateOf(7), 2.8, "borax 1");
  assert.equal(rateOf(9), 15, "Hortiplus 2");
  assert.equal(rateOf(10), 2.8, "borax 2");
  assert.equal(rateOf(11), 0.8, "zinc sulphate late");
  assert.equal(rateOf(12), null, "scouting has no rate");
});

test("workbook sample: ammonium sulphate follows the workbook formula", () => {
  // The workbook's saved value (and the client prompt) is 18.1, but its own
  // formula, which counts the sulphur in both zinc sulphate applications,
  // gives 17.8. The saved value was not recalculated after a change. Listed
  // for the agronomist as workbook problem 15.
  assert.equal(rateOf(8), 17.8);
});

test("workbook sample: totals include manure, the balance does not", () => {
  close(out.totals.n, 81.9, 0.1, "N total");
  close(out.totals.p2o5, 50.53, 0.01, "P2O5 total");
  close(out.totals.k2o, 41.7, 0.01, "K2O total");
  const status = Object.fromEntries(out.balance.map((b) => [b.nutrient, b.status]));
  assert.deepEqual(status, { n: "met", p2o5: "met", k2o: "short", s: "met", mg: "met", b: "met", zn: "short" });
  close(out.balance.find((b) => b.nutrient === "k2o")!.balance, -5.99, 0.01, "K2O short by");
  close(out.balance.find((b) => b.nutrient === "n")!.extra, 12, 1e-9, "manure N shown separately");
});

test("workbook sample: shopping list for 500 acres", () => {
  const lime = out.shopping.find((s) => s.product.id === "lime")!;
  assert.equal(lime.total_kg, 250000);
  assert.equal(lime.bags, 5000);
  const borax = out.shopping.find((s) => s.product.id === "borax")!;
  assert.equal(borax.total_kg, 2800);
  assert.equal(borax.bags, 112);
  assert.deepEqual(out.unconfirmed.map((p) => p.id).sort(), ["hortiplus", "lime", "manure"]);
});

test("roundUp works like the spreadsheet ROUNDUP", () => {
  assert.equal(roundUp(52.28, 0), 53);
  assert.equal(roundUp(2.7272, 1), 2.8);
  assert.equal(roundUp(0.3 * 3, 1), 0.9);
});

test("five-level rating", () => {
  const b = { bound_1: 0.5, bound_2: 1, bound_3: 2, bound_4: 4 };
  assert.equal(rate(0.2, b), "very_low");
  assert.equal(rate(0.5, b), "low");
  assert.equal(rate(1, b), "moderate");
  assert.equal(rate(2, b), "moderate");
  assert.equal(rate(3, b), "high");
  assert.equal(rate(5, b), "very_high");
  assert.equal(rate(null, b), "not_measured");
  assert.equal(rate(0, { bound_1: null, bound_2: null, bound_3: null, bound_4: null }), "not_rated");
  assert.equal(rateForLevel("high", { rate_1: 5, rate_2: 4, rate_3: 3, rate_4: 2, rate_5: 1 }), 2);
  assert.equal(markerPosition(1.5, b), 0.5);
});
