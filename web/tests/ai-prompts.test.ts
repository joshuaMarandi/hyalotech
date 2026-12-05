import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDiagnosis, diagnosisPrompt, explanationPrompt } from "../src/lib/ai/prompts.ts";
import { calculate } from "../src/lib/soil/engine.ts";

const engine = calculate({
  results: { ph: 5.0, phosphorus_mgkg: 6 },
  requirements: [
    { parameter: "ph", unit: "pH", deficient_below: 5.2, optimal_min: 5.8, optimal_max: 7, apply_nutrient: "lime", apply_deficient: 2000, apply_low: 1000, apply_optimal: 0, apply_high: 0 },
    { parameter: "phosphorus", unit: "mg/kg", deficient_below: 7, optimal_min: 15, optimal_max: 30, apply_nutrient: "p2o5", apply_deficient: 60, apply_low: 40, apply_optimal: 20, apply_high: 0 },
  ],
  products: [
    { id: "a", name: "Agricultural lime", kind: "lime", stage: "pre_planting", composition: { caco3: 80 }, unit: "kg", pack_size: 50, foliar_rate_per_ha: null, is_preferred: false, is_active: true },
    { id: "b", name: "DAP", kind: "fertilizer", stage: "planting", composition: { n: 18, p2o5: 46 }, unit: "kg", pack_size: 50, foliar_rate_per_ha: null, is_preferred: false, is_active: true },
  ],
  area_ha: 1.5,
});

test("the explanation prompt carries the plan but no identifying data", () => {
  const prompt = explanationPrompt({ language: "sw", crop: "maize", area_ha: 1.5, planting_in_days: 20, engine });
  assert.match(prompt, /"product": "DAP"/);
  assert.match(prompt, /"class": "deficient"/);
  // The input type has no field for names, phones, codes or places; check the
  // serialised prompt has nothing that looks like them either.
  assert.doesNotMatch(prompt, /HF-[A-Z]-\d|\+255|farmer_|village|lat|lng|[0-9a-f]{8}-[0-9a-f]{4}-/);
});

test("the diagnosis prompt lists library codes and the crop only", () => {
  const prompt = diagnosisPrompt({ crop: "tomato", library: [{ code: "tuta_absoluta", name_en: "Tomato leaf miner", kind: "pest", crops: ["tomato"] }] });
  assert.equal(prompt, "Crop: tomato\n\nLibrary:\ntuta_absoluta (pest): Tomato leaf miner [tomato]");
});

test("cleanDiagnosis drops unknown codes, clamps and sorts, and flags low confidence", () => {
  const d = cleanDiagnosis(
    {
      candidates: [
        { code: "aphids", confidence: 0.41 },
        { code: "made_up", confidence: 0.99 },
        { code: "whiteflies", confidence: 1.4 },
        { code: "aphids", confidence: 0.2 },
      ],
      visible_signs: "Small white insects under the leaves.",
    },
    ["aphids", "whiteflies"],
  );
  assert.deepEqual(d.candidates, [
    { code: "whiteflies", confidence: 1 },
    { code: "aphids", confidence: 0.41 },
  ]);
  assert.equal(d.low_confidence, false);
  assert.equal(cleanDiagnosis({ candidates: [{ code: "aphids", confidence: 0.5 }], visible_signs: "" }, ["aphids"]).low_confidence, true);
  assert.equal(cleanDiagnosis({ candidates: [], visible_signs: "" }, ["aphids"]).low_confidence, true);
});
