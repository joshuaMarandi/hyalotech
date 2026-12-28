/**
 * Prompt builders for the AI adapter. Pure functions so tests can check that
 * no personal data reaches a provider: prompts carry crop, area, soil classes,
 * the computed plan and library codes only. Never farmer names, phone numbers,
 * IDs, villages or coordinates.
 */
import type { EngineOutput } from "../soil/engine.ts";

export type ExplanationInput = {
  language: "en" | "sw";
  crop: string;
  area_ha: number;
  /** Days from today to planting; negative when planting is past. */
  planting_in_days: number;
  engine: EngineOutput;
};

export const EXPLANATION_SYSTEM = [
  "You write fertilizer advice for smallholder farmers in Tanzania, based on a soil test.",
  "The quantities, products and timing are already calculated by an agronomic calculator. Never change, add or remove a product, rate or date, and never invent numbers.",
  "Explain in plain words: what the soil test found, why each product is used, when and how to apply it, and one or two practical tips (safe handling, storing fertilizer dry, applying on moist soil).",
  "Write for a farmer reading on a phone: short paragraphs, no tables, no markdown headings, no emoji. Use kg and litres as given. 120 to 220 words.",
  "When language is sw, write natural Kiswahili as used by extension officers in Tanzania. When language is en, write simple English.",
].join("\n");

export function explanationPrompt(input: ExplanationInput): string {
  const e = input.engine;
  const facts = {
    language: input.language,
    crop: input.crop,
    area_ha: input.area_ha,
    planting_in_days: input.planting_in_days,
    soil: e.parameters
      .filter((p) => p.soil_class)
      .map((p) => ({ parameter: p.parameter, value: p.value, unit: p.unit, class: p.soil_class })),
    plan: e.items.map((i) => ({
      product: i.product_name,
      stage: i.stage,
      days_from_planting: i.day_offset,
      rate_per_ha: `${i.rate_per_ha} ${i.unit}`,
      total_for_farm: `${i.total_quantity} ${i.unit}`,
      packs: i.packs,
      method: i.method,
    })),
    not_covered: e.unmet,
    flags: e.warnings.filter((w) => w.code === "high").map((w) => ("parameter" in w ? w.parameter : null)),
  };
  return `Write the explanation for this plan.\n\n${JSON.stringify(facts, null, 2)}`;
}

export type DiagnosisInput = {
  crop: string | null;
  library: { code: string; name_en: string; kind: string; crops: string[] }[];
};

export const DIAGNOSIS_SYSTEM = [
  "You identify crop pests, diseases and nutrient deficiencies from a field photo taken in Tanzania.",
  "Answer only with codes from the library you are given. If the photo does not show a plant problem, is unclear, or matches nothing in the library, return an empty candidate list.",
  "Give up to three candidates, best first, each with a confidence between 0 and 1 that reflects how sure you are from the visible symptoms alone. Do not be overconfident: similar symptoms should share confidence.",
  "In visible_signs, describe in one short English sentence what you see in the photo.",
].join("\n");

export function diagnosisPrompt(input: DiagnosisInput): string {
  const lib = input.library.map((l) => `${l.code} (${l.kind}): ${l.name_en}${l.crops.length ? ` [${l.crops.join(", ")}]` : ""}`);
  return `Crop: ${input.crop ?? "not stated"}\n\nLibrary:\n${lib.join("\n")}`;
}

/** Below this the farmer is told the answer is uncertain and offered a call to the field officer. */
export const LOW_CONFIDENCE = 0.7;

export type Diagnosis = { candidates: { code: string; confidence: number }[]; visible_signs: string; low_confidence: boolean };

/** Keeps known codes only, clamps confidence, sorts best first, max three. */
export function cleanDiagnosis(raw: { candidates: { code: string; confidence: number }[]; visible_signs: string }, codes: string[]): Diagnosis {
  const known = new Set(codes);
  const seen = new Set<string>();
  const candidates = raw.candidates
    .filter((c) => known.has(c.code) && !seen.has(c.code) && seen.add(c.code))
    .map((c) => ({ code: c.code, confidence: Math.round(Math.min(1, Math.max(0, c.confidence)) * 1000) / 1000 }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
  return {
    candidates,
    visible_signs: raw.visible_signs.slice(0, 300),
    low_confidence: (candidates[0]?.confidence ?? 0) < LOW_CONFIDENCE,
  };
}

export type ScanChatContext = {
  language: "en" | "sw";
  crop: string | null;
  visible_signs: string | null;
  /** Best match first; names and guidance come from the company's pest library. */
  diagnosis: { name: string; kind: string; confidence: number; symptoms?: string | null; management?: string | null }[];
};

/** System prompt for follow-up questions on a scan. Carries the crop and the diagnosis only, no personal data. */
export function scanChatSystem(c: ScanChatContext): string {
  return [
    "You help a smallholder farmer in Tanzania understand a pest or disease diagnosis made from a photo of their crop.",
    "Use the diagnosis and the library guidance below. Answer the farmer's question in plain words, in at most 150 words, with no markdown headings, no tables and no emoji.",
    "Do not invent pesticide names, doses or prices. For chemical control, tell the farmer to use a registered product from an agro dealer, follow the label, and ask the field officer or agronomist. If the diagnosis is uncertain or the farmer describes something different, say so and suggest calling the field officer.",
    "Only talk about crops, pests, diseases, soil and farm practice. Politely decline other topics.",
    c.language === "sw" ? "Write natural Kiswahili as used by extension officers in Tanzania." : "Write simple English.",
    "",
    `Crop: ${c.crop ?? "not stated"}`,
    `What the photo shows: ${c.visible_signs ?? "not recorded"}`,
    "Diagnosis (best first):",
    ...c.diagnosis.map(
      (d) =>
        `- ${d.name} (${d.kind}), confidence ${Math.round(d.confidence * 100)}%` +
        (d.symptoms ? `\n  Symptoms: ${d.symptoms.slice(0, 800)}` : "") +
        (d.management ? `\n  Management: ${d.management.slice(0, 1200)}` : ""),
    ),
  ].join("\n");
}
