import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { explainPlan } from "@/lib/ai";
import type { Database, Json } from "@/lib/database.types";
import { calculate, dueDate, type CropRequirement, type Product, type SoilResultValues } from "@/lib/soil/engine";
import type { GenerateRecommendationInput } from "@/lib/validation";
import { calendarActivity, templateExplanation, type Translate } from "./template";

export type GenerateError = { status: 404 | 422; message: string };

/**
 * Computes the plan for an approved sample, writes the farmer explanation
 * (AI when available, template otherwise) and saves everything in one call.
 * All reads and writes use the caller's client, so RLS applies.
 */
export async function generateRecommendation(
  db: SupabaseClient<Database>,
  userId: string,
  input: Omit<GenerateRecommendationInput, "area_ha"> & { area_ha: number },
): Promise<{ id: string; code: string; ai: "ok" | "fallback" | "error" } | GenerateError> {
  const { data: sample } = await db.from("soil_samples").select("id, farm_id, status").eq("id", input.sample_id).is("deleted_at", null).maybeSingle();
  if (!sample) return { status: 404, message: "Sample not found" };
  if (sample.status !== "approved") return { status: 422, message: "The soil results of this sample are not approved yet" };

  const [{ data: result }, { data: reqs }, { data: products }, { data: crop }] = await Promise.all([
    db.from("soil_results").select("*").eq("sample_id", sample.id).maybeSingle(),
    db.from("crop_requirements").select("*").eq("crop", input.crop),
    db.from("fertilizer_products").select("*").eq("is_active", true).is("deleted_at", null),
    db.from("crops").select("name_en, name_sw").eq("code", input.crop).maybeSingle(),
  ]);
  if (!result) return { status: 422, message: "This sample has no results" };
  // The first calculator uses only rows with the old three-level thresholds.
  const legacy = (reqs ?? []).filter((r) => r.parameter && r.optimal_min !== null && r.optimal_max !== null);
  if (!legacy.length) return { status: 422, message: "No crop requirements are set for this crop" };

  const engine = calculate({
    results: {
      ph: result.ph,
      organic_matter_pct: result.organic_matter_pct,
      nitrogen_pct: result.nitrogen_pct,
      phosphorus_mgkg: result.phosphorus_mgkg,
      potassium_cmolkg: result.potassium_cmolkg,
      calcium_cmolkg: result.calcium_cmolkg,
      magnesium_cmolkg: result.magnesium_cmolkg,
      ec_dsm: result.ec_dsm,
      micronutrients: result.micronutrients as SoilResultValues["micronutrients"],
    },
    requirements: legacy as CropRequirement[],
    products: (products ?? []) as unknown as Product[],
    area_ha: input.area_ha,
  });

  const t = (await getTranslations({ locale: input.language })) as unknown as Translate;
  const cropName = (input.language === "sw" ? crop?.name_sw : crop?.name_en) ?? input.crop;
  const planting = new Date(`${input.planting_date}T00:00:00Z`).getTime();
  const plantingInDays = Math.round((planting - Date.now()) / 86_400_000);

  const ai = await explainPlan({ language: input.language, crop: crop?.name_en ?? input.crop, area_ha: input.area_ha, planting_in_days: plantingInDays, engine }, userId);
  const fallback = templateExplanation(t, { crop: cropName, area_ha: input.area_ha, engine });
  const aiStatus = ai.status === "ok" ? "ok" : ai.reason === "disabled" ? "fallback" : "error";

  const { data: id, error } = await db.rpc("create_recommendation", {
    p: {
      farm_id: sample.farm_id,
      sample_id: sample.id,
      crop: input.crop,
      area_ha: input.area_ha,
      planting_date: input.planting_date,
      language: input.language,
      engine: engine as unknown as Json,
      ai_status: aiStatus,
      ai_draft: ai.status === "ok" ? ai.value : null,
      explanation: ai.status === "ok" ? ai.value : fallback,
      items: engine.items.map((i) => ({
        ...i,
        supplies: i.supplies as Json,
        due_on: dueDate(input.planting_date, i.day_offset),
        activity: calendarActivity(t, i),
      })),
    } as unknown as Json,
  });
  if (error) return { status: 422, message: error.message };

  const { data: rec } = await db.from("recommendations").select("rec_code").eq("id", id).single();
  return { id, code: rec?.rec_code ?? "", ai: aiStatus };
}
