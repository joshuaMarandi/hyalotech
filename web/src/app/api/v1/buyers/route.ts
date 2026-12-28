import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { staffBuyerSchema } from "@/lib/validation";

/**
 * POST /api/v1/buyers: staff register a crop aggregator, distributor or buyer.
 * Needs the buyer approval permission. Creates the account with one of the
 * three buyer roles only, and a business profile that is verified at once.
 */
export async function POST(request: NextRequest) {
  const guard = await requireApiPermission(request, "buyer_profiles", "approve");
  if (!guard.ok) return guard.response;
  const parsed = staffBuyerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(422, "validation", "Check the details");
  const v = parsed.data;
  const email = v.email.toLowerCase();
  const phone = v.phone.trim();

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: v.password,
    email_confirm: true,
    app_metadata: { role: v.role_key },
    user_metadata: { full_name: v.full_name },
  });
  if (error || !created.user) {
    const exists = error?.message.toLowerCase().includes("already") || error?.status === 422;
    return apiError(exists ? 409 : 500, exists ? "conflict" : "server_error", exists ? "An account with this email already exists" : "Could not create the account");
  }
  const id = created.user.id;
  const region = v.region_id ? Number(v.region_id) : null;
  const profile = await admin.from("profiles").update({ phone, region_id: region, created_by: guard.ctx.user.id }).eq("id", id);
  const buyer = profile.error
    ? profile
    : await admin.from("buyer_profiles").insert({
        profile_id: id,
        business_name: v.business_name,
        buyer_type: v.buyer_type,
        contact_person: v.full_name,
        phone,
        email,
        region_id: region,
        verified_at: new Date().toISOString(),
        verified_by: guard.ctx.user.id,
      });
  if (buyer.error) {
    await admin.auth.admin.deleteUser(id);
    return apiError(500, "server_error", buyer.error.message);
  }
  return NextResponse.json({ data: { id } }, { status: 201 });
}
