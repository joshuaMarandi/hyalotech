"use server";

import { cookies, headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getMaintenance } from "@/lib/maintenance";
import { registerBuyerSchema, type RegisterBuyerInput } from "@/lib/validation";
import { LOCALE_COOKIE } from "@/i18n/config";

export type RegisterResult = { ok: true } | { ok: false; error: "invalid" | "exists" | "rate_limited" | "maintenance" | "failed" };

// A few sign-ups per address per hour, per server process. Enough to stop a
// script filling the buyer list; real buyers register once.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const attempts = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    attempts.set(ip, recent);
    return true;
  }
  recent.push(now);
  attempts.set(ip, recent);
  if (attempts.size > 5000) attempts.clear();
  return false;
}

/**
 * Creates a buyer account from the public form. The role is set here, on the
 * server (app_metadata), and only the three buyer roles are accepted. The
 * business profile starts unverified; staff are notified by the database.
 */
export async function registerBuyer(input: RegisterBuyerInput): Promise<RegisterResult> {
  const parsed = registerBuyerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;

  const maintenance = await getMaintenance();
  if (maintenance.enabled) return { ok: false, error: "maintenance" };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  if (limited(ip)) return { ok: false, error: "rate_limited" };

  const store = await cookies();
  const language = store.get(LOCALE_COOKIE)?.value === "sw" ? "sw" : "en";
  const email = v.email.toLowerCase();
  const phone = v.phone.trim();

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: v.password,
    email_confirm: true,
    app_metadata: { role: v.role_key },
    user_metadata: { full_name: v.full_name, language },
  });
  if (error || !created.user) {
    const exists = error?.message.toLowerCase().includes("already") || error?.status === 422;
    return { ok: false, error: exists ? "exists" : "failed" };
  }
  const id = created.user.id;

  const { error: profileError } = await admin.from("profiles").update({ phone }).eq("id", id);
  const { error: buyerError } = profileError
    ? { error: profileError }
    : await admin.from("buyer_profiles").insert({
        profile_id: id,
        business_name: v.business_name,
        buyer_type: v.buyer_type,
        contact_person: v.full_name,
        phone,
        email,
        self_registered: true,
      });
  if (buyerError) {
    // Undo the half-made account so the person can try again with the same email.
    await admin.auth.admin.deleteUser(id);
    return { ok: false, error: "failed" };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: v.password });
  if (signInError) return { ok: false, error: "failed" };
  store.set(LOCALE_COOKIE, language, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  return { ok: true };
}
