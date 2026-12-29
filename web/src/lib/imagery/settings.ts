import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const IMAGERY_SETTINGS_KEY = "imagery.search";
export type ImagerySettings = { max_cloud: number; recent_days: number };
export const IMAGERY_DEFAULTS: ImagerySettings = { max_cloud: 20, recent_days: 30 };

/** Cloud limit (%) and the "recent" window (days), from Settings > System. */
export async function readImagerySettings(supabase: SupabaseClient<Database>): Promise<ImagerySettings> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", IMAGERY_SETTINGS_KEY).maybeSingle();
  const v = (data?.value ?? {}) as Partial<ImagerySettings>;
  const cloud = Number(v.max_cloud);
  const days = Number(v.recent_days);
  return {
    max_cloud: Number.isFinite(cloud) && cloud >= 0 && cloud <= 100 ? cloud : IMAGERY_DEFAULTS.max_cloud,
    recent_days: Number.isInteger(days) && days >= 1 && days <= 365 ? days : IMAGERY_DEFAULTS.recent_days,
  };
}
