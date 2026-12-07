import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext, maintenanceBlock } from "@/lib/api/context";

/** GET /api/v1/me: profile, role and effective permissions of the caller. */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const blocked = await maintenanceBlock(ctx);
  if (blocked) return blocked;
  const { data: profile, error } = await ctx.supabase
    .from("users_list")
    .select("id, full_name, email, phone, role_key, role_name, region_id, region_name, language")
    .eq("id", ctx.user.id)
    .maybeSingle();
  if (error) return apiError(500, "server_error", error.message);
  return NextResponse.json({ data: { profile, permissions: ctx.permissions } });
}
