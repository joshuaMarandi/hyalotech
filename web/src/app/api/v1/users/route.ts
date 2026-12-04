import { NextResponse, type NextRequest } from "next/server";
import { apiError, dbError, requireApiPermission } from "@/lib/api/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserSchema } from "@/lib/validation";

/**
 * POST /api/v1/users: create a user with a role and an initial password.
 * The caller's own client checks which roles they may assign; the service
 * key only performs the Auth admin call.
 */
export async function POST(request: NextRequest) {
  const guard = await requireApiPermission(request, "users", "create");
  if (!guard.ok) return guard.response;
  const { supabase } = guard.ctx;

  const parsed = createUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(422, "validation", "Invalid user details");
  const input = parsed.data;

  const { data: roles, error: rolesError } = await supabase.rpc("assignable_roles");
  if (rolesError) return dbError(rolesError);
  if (!roles?.some((r) => r.key === input.role_key)) {
    return apiError(403, "forbidden", "You cannot assign this role");
  }

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    app_metadata: { role: input.role_key },
    user_metadata: { full_name: input.full_name },
  });
  if (error || !created.user) {
    const exists = error?.message.toLowerCase().includes("already");
    return apiError(exists ? 409 : 500, exists ? "conflict" : "server_error", error?.message ?? "Could not create user");
  }

  // Region and phone are set through the audited admin function as the caller.
  const { error: updateError } = await supabase.rpc("admin_update_user", {
    p_user_id: created.user.id,
    p_role_key: input.role_key,
    p_region_id: input.region_id,
    p_is_active: true,
    p_full_name: input.full_name,
    p_phone: input.phone || null,
  });
  if (updateError) return dbError(updateError);

  return NextResponse.json({ data: { id: created.user.id } }, { status: 201 });
}
