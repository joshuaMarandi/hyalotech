import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, toPermissionMap } from "@/lib/permissions";
import type { Action, PermissionMap, ProfileRow, RoleKey } from "@/lib/types";

export type SessionUser = {
  id: string;
  email: string | null;
  profile: ProfileRow;
  role: { key: RoleKey; name: string };
  regionName: string | null;
  avatarUrl: string | null;
  permissions: PermissionMap;
  /** Shell counts: sidebar badges, unread notifications, idle sign-out minutes. */
  counts: ShellCounts;
};

export type ShellCounts = {
  idle_minutes: number;
  unread_notifications: number;
  results_to_approve?: number;
  recommendations_to_review?: number;
  responses_to_review?: number;
  scans_to_review?: number;
  demo_plots_to_review?: number;
};

/**
 * The signed-in user with profile, role and effective permissions, or null.
 * Cached per request so layout and page share one lookup.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const [{ data: profile }, { data: perms }, { data: counts }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*, role:roles(key, name), region:regions(name)")
      .eq("id", auth.user.id)
      .maybeSingle(),
    supabase.rpc("my_permissions"),
    // Older databases without migration 0025 answer with an error: no counts then.
    supabase.rpc("shell_summary"),
  ]);

  if (!profile || !profile.role || !profile.is_active || profile.deleted_at) return null;

  let avatarUrl: string | null = null;
  if (profile.avatar_path) {
    const { data } = await supabase.storage.from("avatars").createSignedUrl(profile.avatar_path, 60 * 60);
    avatarUrl = data?.signedUrl ?? null;
  }

  const { role, region, ...row } = profile;
  return {
    id: auth.user.id,
    email: auth.user.email ?? null,
    // Json columns are narrowed to their app types here, once.
    profile: row as unknown as ProfileRow,
    role: { key: role.key as RoleKey, name: role.name },
    regionName: region?.name ?? null,
    avatarUrl,
    permissions: toPermissionMap(perms ?? []),
    counts: { idle_minutes: 0, unread_notifications: 0, ...((counts as Partial<ShellCounts> | null) ?? {}) },
  };
});

/** Use in pages and layouts that need a signed-in, active user. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/signout?reason=inactive");
  return user;
}

/** Page guard: 404 when the role cannot use the module (RLS also blocks the data). */
export async function requirePermission(module: string, action: Action = "view"): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.permissions, module, action)) {
    const { notFound } = await import("next/navigation");
    notFound();
  }
  return user;
}

/** A buyer portal page: the permission and a buyer account (Part 6). */
export async function requireBuyerPage(module: string, action: Action = "view"): Promise<SessionUser> {
  const user = await requirePermission(module, action);
  const { isBuyerRole } = await import("@/lib/types");
  if (!isBuyerRole(user.role.key)) {
    const { notFound } = await import("next/navigation");
    notFound();
  }
  return user;
}

/** A staff or farmer page that buyer accounts never open, even with the permission. */
export async function requireStaffPage(module: string, action: Action = "view"): Promise<SessionUser> {
  const user = await requirePermission(module, action);
  const { isBuyerRole } = await import("@/lib/types");
  if (isBuyerRole(user.role.key)) {
    const { notFound } = await import("next/navigation");
    notFound();
  }
  return user;
}
