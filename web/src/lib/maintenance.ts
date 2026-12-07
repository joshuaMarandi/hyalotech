import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type MaintenanceStatus = {
  enabled: boolean;
  message: string;
  since: string | null;
  /** The caller may keep working (Super Admin) */
  exempt: boolean;
};

const OFF: MaintenanceStatus = { enabled: false, message: "", since: null, exempt: false };

/**
 * Reads maintenance mode for the caller of the given client. If the status
 * cannot be read the app stays open: maintenance mode is an operational
 * notice, not a security boundary (RLS is).
 */
export async function readMaintenance(supabase: SupabaseClient<Database>): Promise<MaintenanceStatus> {
  const { data, error } = await supabase.rpc("maintenance_status");
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return OFF;
  const v = data as Record<string, unknown>;
  return {
    enabled: v.enabled === true,
    message: typeof v.message === "string" ? v.message : "",
    since: typeof v.since === "string" ? v.since : null,
    exempt: v.exempt === true,
  };
}

/** Maintenance status for the current request's session, cached per request. */
export const getMaintenance = cache(async () => readMaintenance(await createClient()));
