import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/database.types";
import { calculateProgramme, PROGRAMME_NUTRIENTS, type ProgrammeNutrient, type ProgrammeOutput, type ProgrammeProduct, type ProgrammeStep } from "./programme";
import type { Rating } from "./rating";
import { bandPosition, classify, deriveValues, pickReference, textureClassOf, type RefBand, type SoilReference } from "./reference";
import { recommend, type RecLine } from "./recommend";

type Db = SupabaseClient<Database>;
export type SoilReportRow = Tables<"soil_reports">;
export type CropChoice = { crop: string; yield_goal: number | null; method?: string | null };
export type Subsoil = { ph?: number | null; moisture?: number | null; cec?: number | null };

export type ReportValue = {
  code: string;
  name_en: string;
  name_sw: string;
  unit: string;
  group: string;
  kind: string;
  ppm: number | null;
  kg_acre: number | null;
  text: string | null;
  rating: Rating | null;
  /** Classification with the soil test configuration references. */
  classified: {
    reference_name_en: string;
    reference_name_sw: string;
    value: number;
    unit: string;
    test_method: string | null;
    band_index: number;
    band: RefBand;
    bands: RefBand[];
    position: number;
  } | null;
  /** True for C/N and ESP, worked out from other values. */
  derived?: boolean;
};

export type ChoiceGuideline = {
  crop: string;
  crop_name_en: string;
  crop_name_sw: string;
  yield_goal: number | null;
  method: string | null;
  /** kg/acre by nutrient; empty when the crop has no programme yet. */
  requirements: Partial<Record<ProgrammeNutrient | "lime" | "manure", number>>;
  programme_name: string | null;
  /** The crop's targets from Crop requirements, to compare the actual yield and season with. */
  target: { yield_target: number | null; yield_unit: string; duration_min_days: number | null; duration_max_days: number | null } | null;
};

export type SoilReportData = {
  report: SoilReportRow;
  sample: Tables<"soil_samples_list">;
  values: ReportValue[];
  choices: ChoiceGuideline[];
  programme: (Tables<"crop_programmes"> & { steps: ProgrammeStep[] }) | null;
  plan: ProgrammeOutput | null;
  /** Worked out from the classified results and the crop requirements of the first crop choice. */
  recommendations: RecLine[];
  rating_crop: { code: string; name_en: string; name_sw: string } | null;
  /** In-stock dealer products linked to the library products on the shopping list. */
  dealerProducts: { id: string; product_id: string; name: string; dealer_name: string | null; price_tzs: number | null }[];
};

type ProgrammeBundle = {
  programme: Tables<"crop_programmes">;
  requirements: Tables<"programme_requirements">[];
  steps: ProgrammeStep[];
};

async function loadProgramme(db: Db, where: { id?: string | null; crop?: string }): Promise<ProgrammeBundle | null> {
  let q = db.from("crop_programmes").select("*").is("deleted_at", null);
  if (where.id) q = q.eq("id", where.id);
  else if (where.crop) q = q.eq("crop", where.crop).eq("is_active", true);
  else return null;
  const { data: programme } = await q.order("created_at").limit(1).maybeSingle();
  if (!programme) return null;
  const [{ data: requirements }, { data: steps }] = await Promise.all([
    db.from("programme_requirements").select("*").eq("programme_id", programme.id),
    db.from("programme_steps").select("*").eq("programme_id", programme.id).order("position"),
  ]);
  return { programme, requirements: requirements ?? [], steps: (steps ?? []) as ProgrammeStep[] };
}

function toProduct(p: Tables<"fertilizer_products">): ProgrammeProduct {
  return {
    id: p.id,
    name: p.name,
    composition: (p.composition ?? {}) as ProgrammeProduct["composition"],
    pack_size: p.pack_size,
    confirm_status: p.confirm_status as ProgrammeProduct["confirm_status"],
  };
}

/** Everything the soil report shows, with the programme worked out. RLS decides what the caller may read. */
export async function loadSoilReport(db: Db, id: string): Promise<SoilReportData | null> {
  const { data: report } = await db.from("soil_reports").select("*").eq("id", id).maybeSingle();
  if (!report) return null;
  const [{ data: sample }, { data: params }, { data: values }, { data: refRows }] = await Promise.all([
    db.from("soil_samples_list").select("*").eq("id", report.sample_id).maybeSingle(),
    db.from("soil_parameters").select("*").eq("is_active", true).order("display_order"),
    db.from("soil_result_values").select("parameter_id, value_num, value_text").eq("sample_id", report.sample_id),
    db.from("soil_reference_ranges").select("*, soil_reference_bands(position, level, label_en, label_sw, range_text, upper, upper_inclusive)").eq("is_active", true),
  ]);
  const references: SoilReference[] = (refRows ?? []).map((r) => {
    const { soil_reference_bands: bands, ...rest } = r as typeof r & { soil_reference_bands: RefBand[] };
    return { ...rest, convert_factor: Number(rest.convert_factor), bands: [...(bands ?? [])].map((b) => ({ ...b, upper: b.upper === null ? null : Number(b.upper) })).sort((a, b) => a.position - b.position) } as SoilReference;
  });
  if (!sample) return null;

  const choicesIn = (Array.isArray(report.crop_choices) ? report.crop_choices : []) as CropChoice[];
  const ratingCrop = choicesIn[0]?.crop ?? sample.crop ?? null;
  const crops = [...new Set([ratingCrop, ...choicesIn.map((c) => c.crop)].filter(Boolean))] as string[];
  const [{ data: reqs }, { data: cropRows }, mainProgramme, { data: targetRows }] = await Promise.all([
    ratingCrop ? db.from("crop_requirements").select("*").eq("crop", ratingCrop) : Promise.resolve({ data: [] as Tables<"crop_requirements">[] }),
    crops.length ? db.from("crops").select("code, name_en, name_sw").in("code", crops) : Promise.resolve({ data: [] as { code: string; name_en: string; name_sw: string }[] }),
    loadProgramme(db, { id: report.programme_id, crop: report.programme_id ? undefined : (ratingCrop ?? undefined) }),
    crops.length
      ? db.from("crop_targets").select("crop, yield_target, yield_unit, duration_min_days, duration_max_days").in("crop", crops)
      : Promise.resolve({ data: [] as Pick<Tables<"crop_targets">, "crop" | "yield_target" | "yield_unit" | "duration_min_days" | "duration_max_days">[] }),
  ]);
  const targetOf = new Map((targetRows ?? []).map((r) => [r.crop, r]));
  const factor = (Number(report.soil_volume) * Number(report.bulk_density)) / 1000;
  const byParam = new Map((values ?? []).map((v) => [v.parameter_id, v]));
  const textureCode = (params ?? []).find((p) => p.code === "soil_texture");
  const texture = textureClassOf(textureCode ? byParam.get(textureCode.id)?.value_text : null);

  const classifyLine = (value: number | null, ref: SoilReference | null): ReportValue["classified"] => {
    const c = classify(value, ref);
    if (!c) return null;
    return {
      reference_name_en: c.reference.name_en,
      reference_name_sw: c.reference.name_sw,
      value: c.value,
      unit: c.reference.unit,
      test_method: c.reference.test_method,
      band_index: c.bandIndex,
      band: c.band,
      bands: [...c.reference.bands].sort((a, b) => a.position - b.position),
      position: bandPosition(c),
    };
  };

  const reportValues: ReportValue[] = (params ?? []).map((p) => {
    const v = byParam.get(p.id);
    const ppm = v?.value_num === null || v?.value_num === undefined ? null : Number(v.value_num);
    const classified = p.kind === "numeric" ? classifyLine(ppm, pickReference(references, { parameter_code: p.code }, { texture })) : null;
    return {
      code: p.code,
      name_en: p.name_en,
      name_sw: p.name_sw,
      unit: p.unit,
      group: p.report_group,
      kind: p.kind,
      ppm,
      kg_acre: ppm !== null && p.per_acre ? ppm * factor : null,
      text: v?.value_text ?? null,
      rating: p.kind !== "numeric" ? null : ppm === null ? "not_measured" : (classified?.band.level ?? (classified ? null : "not_rated")),
      classified,
    };
  });
  const derived = deriveValues(Object.fromEntries(reportValues.map((v) => [v.code, v.ppm])), references, { texture });
  for (const key of ["c_n_ratio", "esp"] as const) {
    const ref = pickReference(references, { derive: key });
    if (!ref || derived[key] === null) continue;
    const classified = classifyLine(derived[key], ref);
    reportValues.push({
      code: key,
      name_en: ref.name_en,
      name_sw: ref.name_sw,
      unit: ref.unit,
      group: "property",
      kind: "numeric",
      ppm: derived[key],
      kg_acre: null,
      text: null,
      rating: classified?.band.level ?? null,
      classified,
      derived: true,
    });
  }
  const soilPpm = Object.fromEntries(reportValues.filter((v) => v.ppm !== null).map((v) => [v.code, v.ppm]));

  // Products used by the programmes.
  const programmes = new Map<string, ProgrammeBundle | null>();
  if (mainProgramme) programmes.set(mainProgramme.programme.crop, mainProgramme);
  for (const c of choicesIn) {
    if (!programmes.has(c.crop)) programmes.set(c.crop, await loadProgramme(db, { crop: c.crop }));
  }
  const productIds = [...new Set([...programmes.values()].flatMap((p) => p?.steps.map((s) => s.product_id) ?? []).filter(Boolean))] as string[];
  const { data: productRows } = productIds.length
    ? await db.from("fertilizer_products").select("*").in("id", productIds)
    : { data: [] as Tables<"fertilizer_products">[] };
  const products = (productRows ?? []).map(toProduct);

  const acres = Number(report.acres ?? 0) || 1;
  const run = (bundle: ProgrammeBundle, yieldGoal: number | null) =>
    calculateProgramme({
      yield_goal_t_acre: yieldGoal ?? Number(bundle.programme.yield_goal_t_acre),
      soil_volume_m3_acre: Number(report.soil_volume),
      bulk_density: Number(report.bulk_density),
      acres,
      soil_ppm: soilPpm,
      requirements: bundle.requirements.map((r) => ({
        nutrient: r.nutrient as ProgrammeNutrient,
        per_t_yield: Number(r.per_t_yield),
        constant: Number(r.constant),
        soil_parameter: r.soil_parameter,
        soil_factor: Number(r.soil_factor),
      })),
      steps: bundle.steps,
      products,
    });

  const valueByCode = new Map(reportValues.map((v) => [v.code, v]));
  const paramName = new Map((params ?? []).map((p) => [p.code, p]));
  const recommendations = recommend(
    (reqs ?? [])
      .filter((r) => r.parameter_code)
      .map((r) => ({
        parameter_code: r.parameter_code!,
        name: paramName.get(r.parameter_code!)?.name_en ?? r.parameter_code!,
        unit: r.unit,
        min: r.optimal_min === null ? null : Number(r.optimal_min),
        max: r.optimal_max === null ? null : Number(r.optimal_max),
        notes: r.notes,
      })),
    Object.fromEntries(
      reqs
        ?.filter((r) => r.parameter_code)
        .map((r) => {
          const v = valueByCode.get(r.parameter_code!);
          return [
            r.parameter_code!,
            v
              ? {
                  value: v.ppm,
                  unit: v.unit,
                  kg_acre: v.kg_acre,
                  ref_value: v.classified?.value ?? null,
                  ref_unit: v.classified?.unit ?? null,
                  class_label: v.classified ? (v.classified.band.label_en ?? v.classified.band.level) : null,
                }
              : undefined,
          ];
        }) ?? [],
    ),
  );

  const firstYield = choicesIn[0]?.yield_goal ?? null;
  const plan = mainProgramme ? run(mainProgramme, firstYield) : null;

  const cropName = new Map((cropRows ?? []).map((c) => [c.code, c]));
  const choices: ChoiceGuideline[] = choicesIn.slice(0, 3).map((c) => {
    const bundle = programmes.get(c.crop) ?? null;
    const out = bundle ? run(bundle, c.yield_goal) : null;
    const requirements: ChoiceGuideline["requirements"] = {};
    if (bundle && out) {
      for (const r of bundle.requirements) requirements[r.nutrient as ProgrammeNutrient] = Math.max(0, out.requirements[r.nutrient as ProgrammeNutrient]);
      const lime = out.lines.find((l) => l.product && l.step.method === "fixed" && (l.product.composition.ca ?? 0) > 0 && l.step.stage === "pre_planting");
      const manure = out.lines.find((l) => l.product && l.step.method === "fixed" && !l.step.in_balance && l !== lime);
      if (lime?.rate) requirements.lime = lime.rate;
      if (manure?.rate) requirements.manure = manure.rate;
    }
    return {
      crop: c.crop,
      crop_name_en: cropName.get(c.crop)?.name_en ?? c.crop,
      crop_name_sw: cropName.get(c.crop)?.name_sw ?? c.crop,
      yield_goal: c.yield_goal ?? (bundle ? Number(bundle.programme.yield_goal_t_acre) : null),
      method: c.method ?? null,
      requirements,
      programme_name: bundle?.programme.name ?? null,
      target: (() => {
        const tg = targetOf.get(c.crop);
        return tg
          ? { yield_target: tg.yield_target === null ? null : Number(tg.yield_target), yield_unit: tg.yield_unit, duration_min_days: tg.duration_min_days, duration_max_days: tg.duration_max_days }
          : null;
      })(),
    };
  });

  // Dealer products linked to the shopping list, so the farmer can order.
  const shoppingIds = plan?.shopping.map((s) => s.product.id) ?? [];
  const { data: dealer } = shoppingIds.length
    ? await db
        .from("dealer_products_list")
        .select("id, fertilizer_product_id, name, dealer_name, price_tzs")
        .in("fertilizer_product_id", shoppingIds)
        .eq("in_stock", true)
        .is("deleted_at", null)
        .order("price_tzs")
        .limit(100)
    : { data: [] };

  return {
    report,
    sample,
    values: reportValues,
    choices,
    programme: mainProgramme ? { ...mainProgramme.programme, steps: mainProgramme.steps } : null,
    plan,
    recommendations,
    rating_crop: ratingCrop ? { code: ratingCrop, name_en: cropName.get(ratingCrop)?.name_en ?? ratingCrop, name_sw: cropName.get(ratingCrop)?.name_sw ?? ratingCrop } : null,
    dealerProducts: (dealer ?? []).map((d) => ({ id: d.id ?? "", product_id: d.fertilizer_product_id ?? "", name: d.name ?? "", dealer_name: d.dealer_name, price_tzs: d.price_tzs })),
  };
}

export const REPORT_NUTRIENTS = PROGRAMME_NUTRIENTS;
