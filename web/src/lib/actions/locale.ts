"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";

/** Switch interface language; saved on the profile when signed in. */
export async function setLocale(locale: string) {
  if (!isLocale(locale)) return { ok: false as const };
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await supabase.from("profiles").update({ language: locale }).eq("id", data.user.id);
  }
  return { ok: true as const };
}
