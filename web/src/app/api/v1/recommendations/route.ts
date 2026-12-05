import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { generateRecommendation } from "@/lib/recommendations/generate";
import { generateRecommendationSchema, toNumber } from "@/lib/validation";

/**
 * POST /api/v1/recommendations
 * Body: { sample_id, crop, area_ha, planting_date, language }
 * Computes the plan from approved soil results and saves it for review.
 */
export async function POST(request: NextRequest) {
  const guard = await requireApiPermission(request, "recommendations", "create");
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = generateRecommendationSchema.safeParse(body && typeof body === "object" ? { ...body, area_ha: String((body as { area_ha?: unknown }).area_ha ?? "") } : body);
  if (!parsed.success) return apiError(422, "validation", "Invalid request");

  const result = await generateRecommendation(guard.ctx.supabase, guard.ctx.user.id, { ...parsed.data, area_ha: toNumber(parsed.data.area_ha)! });
  if ("status" in result) return apiError(result.status, result.status === 404 ? "not_found" : "validation", result.message);
  return NextResponse.json({ data: result }, { status: 201 });
}
