import { NextResponse, type NextRequest } from "next/server";
import { apiError, dbError, requireApiPermission } from "@/lib/api/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { updateUserSchema } from "@/lib/validation";

const BAN_FOREVER = "876000h"; // 100 years

/**
 * PATCH /api/v1/users/:id: role, region, active flag, name, phone and an
 * optional new password. admin_update_user() enforces the role rules in the
 * database as the caller; only then are Auth metadata and the ban updated.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext<"/api/v1/users/[id]">) {
  const { id } = await params;
  const guard = await requireApiPermission(request, "users", "edit");
  if (!guard.ok) return guard.response;

  const parsed = updateUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(422, "validation", "Invalid user details");
  const input = parsed.data;

  const { error } = await guard.ctx.supabase.rpc("admin_update_user", {
    p_user_id: id,
    p_role_key: input.role_key,
    p_region_id: input.region_id,
    p_is_active: input.is_active,
    p_full_name: input.full_name,
    p_phone: input.phone || null,
  });
  if (error) return dbError(error);

  const admin = createAdminClient();
  const { error: authError } = await admin.auth.admin.updateUserById(id, {
    app_metadata: { role: input.role_key },
    ban_duration: input.is_active ? "none" : BAN_FOREVER,
    ...(input.password ? { password: input.password } : {}),
  });
  if (authError) return apiError(500, "server_error", authError.message);

  return NextResponse.json({ data: { id } });
}
