import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/database.types";
import { calculateProgramme, PROGRAMME_NUTRIENTS, type ProgrammeNutrient, type ProgrammeOutput, type ProgrammeProduct, type ProgrammeStep } from "./programme";
import { rate, type Rating } from "./rating";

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
  bounds: [number, number, number, number] | null;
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
};

export type SoilReportData = {
  report: SoilReportRow;
  sample: Tables<"soil_samples_list">;
  values: ReportValue[];
  choices: ChoiceGuideline[];
  programme: (Tables<"crop_programmes"> & { steps: ProgrammeStep[] }) | null;
  plan: ProgrammeOutput | null;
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
  const [{ data: sample }, { data: params }, { data: values }] = await Promise.all([
    db.from("soil_samples_list").select("*").eq("id", report.sample_id).maybeSingle(),
    db.from("soil_parameters").select("*").eq("is_active", true).order("display_order"),
    db.from("soil_result_values").select("parameter_id, value_num, value_text").eq("sample_id", report.sample_id),
  ]);
  if (!sample) return null;

  const choicesIn = (Array.isArray(report.crop_choices) ? report.crop_choices : []) as CropChoice[];
  const ratingCrop = choicesIn[0]?.crop ?? sample.crop ?? null;
  const crops = [...new Set([ratingCrop, ...choicesIn.map((c) => c.crop)].filter(Boolean))] as string[];
  const [{ data: reqs }, { data: cropRows }, mainProgramme] = await Promise.all([
    ratingCrop ? db.from("crop_requirements").select("*").eq("crop", ratingCrop) : Promise.resolve({ data: [] as Tables<"crop_requirements">[] }),
    crops.length ? db.from("crops").select("code, name_en, name_sw").in("code", crops) : Promise.resolve({ data: [] as { code: string; name_en: string; name_sw: string }[] }),
    loadProgramme(db, { id: report.programme_id, crop: report.programme_id ? undefined : (ratingCrop ?? undefined) }),
  ]);
  const reqByCode = new Map((reqs ?? []).filter((r) => r.parameter_code).map((r) => [r.parameter_code!, r]));
  const factor = (Number(report.soil_volume) * Number(report.bulk_density)) / 1000;
  const byParam = new Map((values ?? []).map((v) => [v.parameter_id, v]));

  const reportValues: ReportValue[] = (params ?? []).map((p) => {
    const v = byParam.get(p.id);
    const ppm = v?.value_num === null || v?.value_num === undefined ? null : Number(v.value_num);
    const req = reqByCode.get(p.code);
    const bounds = req && req.bound_1 !== null ? ([req.bound_1, req.bound_2, req.bound_3, req.bound_4] as [number, number, number, number]) : null;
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
      rating: p.kind === "numeric" && p.ratable ? rate(ppm, req) : null,
      bounds,
    };
  });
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
    dealerProducts: (dealer ?? []).map((d) => ({ id: d.id ?? "", product_id: d.fertilizer_product_id ?? "", name: d.name ?? "", dealer_name: d.dealer_name, price_tzs: d.price_tzs })),
  };
}

export const REPORT_NUTRIENTS = PROGRAMME_NUTRIENTS;
