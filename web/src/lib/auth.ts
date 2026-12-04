import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRow, RoleKey } from "@/lib/database.types";

export type SessionUser = {
  id: string;
  email: string | null;
  profile: ProfileRow;
  role: { key: RoleKey; name: string };
  regionName: string | null;
  avatarUrl: string | null;
};

/**
 * The signed-in user with profile and role, or null. Cached per request so
 * layout and page share one lookup.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*, role:roles(key, name), region:regions(name)")
    .eq("id", auth.user.id)
    .maybeSingle<ProfileRow & { role: { key: RoleKey; name: string } | null; region: { name: string } | null }>();

  if (!profile || !profile.role || !profile.is_active || profile.deleted_at) return null;

  let avatarUrl: string | null = null;
  if (profile.avatar_path) {
    const { data } = await supabase.storage.from("avatars").createSignedUrl(profile.avatar_path, 60 * 60);
    avatarUrl = data?.signedUrl ?? null;
  }

  const { role, region, ...row } = profile;
  return { id: auth.user.id, email: auth.user.email ?? null, profile: row, role, regionName: region?.name ?? null, avatarUrl };
});

/** Use in pages and layouts that need a signed-in, active user. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/signout?reason=inactive");
  return user;
}
