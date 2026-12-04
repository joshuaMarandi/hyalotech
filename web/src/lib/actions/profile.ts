"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  preferencesSchema,
  profileDetailsSchema,
  type PreferencesInput,
  type ProfileDetailsInput,
} from "@/lib/validation";
import { LOCALE_COOKIE } from "@/i18n/config";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function currentUserId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

export async function updateProfileDetails(input: ProfileDetailsInput): Promise<ActionResult> {
  const parsed = profileDetailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const { supabase, userId } = await currentUserId();
  if (!userId) return { ok: false, error: "unauthorized" };

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.full_name, phone: parsed.data.phone || null })
    .eq("id", userId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updatePreferences(input: PreferencesInput): Promise<ActionResult> {
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const { supabase, userId } = await currentUserId();
  if (!userId) return { ok: false, error: "unauthorized" };

  const { error } = await supabase
    .from("profiles")
    .update({ language: parsed.data.language, notification_prefs: parsed.data.notification_prefs })
    .eq("id", userId);
  if (error) return { ok: false, error: error.message };

  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data.language, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  return { ok: true };
}

const AVATAR_PATH = /^[0-9a-f-]{36}\/avatar-\d+\.(jpg|png|webp)$/;

/** Points the profile at an uploaded avatar (or clears it) and removes the old file. */
export async function setAvatarPath(path: string | null): Promise<ActionResult> {
  const { supabase, userId } = await currentUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (path !== null && (!AVATAR_PATH.test(path) || !path.startsWith(`${userId}/`))) {
    return { ok: false, error: "validation" };
  }

  const { data: current } = await supabase.from("profiles").select("avatar_path").eq("id", userId).single();
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
  if (error) return { ok: false, error: error.message };

  if (current?.avatar_path && current.avatar_path !== path) {
    await supabase.storage.from("avatars").remove([current.avatar_path]);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
