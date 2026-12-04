"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { signInSchema, type SignInInput } from "@/lib/validation";
import { LOCALE_COOKIE } from "@/i18n/config";

export type SignInResult = { ok: true } | { ok: false; error: "invalid" | "rate_limited" | "inactive" };

export async function signIn(input: SignInInput): Promise<SignInResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { ok: false, error: error.status === 429 ? "rate_limited" : "invalid" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("language, is_active, deleted_at")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active || profile.deleted_at) {
    await supabase.auth.signOut();
    return { ok: false, error: "inactive" };
  }

  const store = await cookies();
  store.set(LOCALE_COOKIE, profile.language, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  return { ok: true };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
