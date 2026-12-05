import type { EngineOutput, PlanItem } from "../soil/engine.ts";

/** A translator for one locale (next-intl's t, or a test stub). */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function whenText(t: Translate, day: number): string {
  if (day < 0) return t("recs.template.when.before", { days: -day });
  if (day === 0) return t("recs.template.when.at");
  return t("recs.template.when.after", { days: day });
}

/** Short calendar line for one plan item, in the recommendation's language. */
export function calendarActivity(t: Translate, item: PlanItem): string {
  return t("recs.template.activity", {
    stage: t(`products.stages.${item.stage}`),
    product: item.product_name,
    rate: fmt(item.rate_per_ha),
    total: fmt(item.total_quantity),
    unit: item.unit,
  });
}

/**
 * Deterministic farmer explanation, used when no AI provider is configured or
 * the AI call fails. Built only from the calculator output.
 */
export function templateExplanation(t: Translate, input: { crop: string; area_ha: number; engine: EngineOutput }): string {
  const e = input.engine;
  const paragraphs: string[] = [t("recs.template.intro", { crop: input.crop, area: fmt(input.area_ha) })];

  const short = e.parameters.filter((p) => p.soil_class === "deficient" || p.soil_class === "low").map((p) => t(`soil.params.${p.parameter}`).toLowerCase());
  const high = e.parameters.filter((p) => p.soil_class === "high").map((p) => t(`soil.params.${p.parameter}`).toLowerCase());
  paragraphs.push(short.length ? t("recs.template.findingsShort", { list: short.join(", ") }) : t("recs.template.findingsNone", { crop: input.crop }));
  if (high.length) paragraphs.push(t("recs.template.findingsHigh", { list: high.join(", ") }));

  if (e.items.length === 0) {
    paragraphs.push(t("recs.template.noPlan"));
  } else {
    const lines = e.items.map((i) => {
      const parts = [
        t("recs.template.item", { when: whenText(t, i.day_offset), product: i.product_name, rate: fmt(i.rate_per_ha), total: fmt(i.total_quantity), unit: i.unit }),
        t(`recs.template.method.${i.method}`),
      ];
      if (i.packs) parts.push(t(i.unit === "l" ? "recs.template.packsL" : "recs.template.packs", { packs: i.packs }));
      return parts.join(" ");
    });
    paragraphs.push([t("recs.template.planIntro"), ...lines].join("\n"));
  }

  const unmet = Object.keys(e.unmet).map((n) => t(`recs.nutrients.${n}`).toLowerCase());
  if (unmet.length) paragraphs.push(t("recs.template.unmet", { list: unmet.join(", ") }));
  paragraphs.push(t("recs.template.tips"));
  return paragraphs.join("\n\n");
}
