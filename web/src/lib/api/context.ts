import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createJsClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";
import { readMaintenance } from "@/lib/maintenance";
import { can, toPermissionMap } from "@/lib/permissions";
import { createClient as createCookieClient } from "@/lib/supabase/server";
import type { Action, PermissionMap } from "@/lib/types";

export type ApiContext = {
  supabase: SupabaseClient<Database>;
  user: User;
  permissions: PermissionMap;
};

export type ApiErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation"
  | "conflict"
  | "rate_limited"
  | "maintenance"
  | "server_error";

export function apiError(status: number, code: ApiErrorCode, message: string, fields?: Record<string, string>) {
  return NextResponse.json({ error: { code, message, ...(fields ? { fields } : {}) } }, { status });
}

/**
 * Resolves the caller from the session cookie (web) or a Bearer token
 * (Android). The returned client carries the caller's JWT, so RLS applies.
 */
export async function getApiContext(request: NextRequest): Promise<ApiContext | null> {
  const header = request.headers.get("authorization");
  let supabase: SupabaseClient<Database>;
  let token: string | undefined;

  if (header?.toLowerCase().startsWith("bearer ")) {
    token = header.slice(7).trim();
    const env = publicEnv();
    supabase = createJsClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } else {
    supabase = await createCookieClient();
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: perms } = await supabase.rpc("my_permissions");
  return { supabase, user: data.user, permissions: toPermissionMap(perms ?? []) };
}

/**
 * 503 while maintenance mode is on, unless the caller is a Super Admin.
 * The Android app shows the message and keeps its outbox for later.
 */
export async function maintenanceBlock(ctx: ApiContext): Promise<NextResponse | null> {
  const m = await readMaintenance(ctx.supabase);
  if (!m.enabled || m.exempt) return null;
  return apiError(503, "maintenance", m.message || "Hyalotech is under maintenance. Try again later.");
}

type Guarded = { ok: true; ctx: ApiContext } | { ok: false; response: NextResponse };

/** Auth plus a permission check, for route handlers. */
export async function requireApiPermission(request: NextRequest, module: string, action: Action): Promise<Guarded> {
  const ctx = await getApiContext(request);
  if (!ctx) return { ok: false, response: apiError(401, "unauthorized", "Sign in required") };
  const blocked = await maintenanceBlock(ctx);
  if (blocked) return { ok: false, response: blocked };
  if (!can(ctx.permissions, module, action)) {
    return { ok: false, response: apiError(403, "forbidden", `Missing permission ${module}.${action}`) };
  }
  return { ok: true, ctx };
}

/** Maps a Postgres / PostgREST error to an API response. */
export function dbError(error: { code?: string; message: string }) {
  if (error.code === "42501") return apiError(403, "forbidden", error.message);
  if (error.code === "P0002") return apiError(404, "not_found", error.message);
  if (error.code === "23505") return apiError(409, "conflict", error.message);
  if (error.code === "22023" || error.code === "23514" || error.code === "23503") return apiError(422, "validation", error.message);
  return apiError(500, "server_error", error.message);
}
