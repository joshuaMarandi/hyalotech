import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoreTable, StoredRow, SyncStore } from "./push";

const CODE_COLUMN: Partial<Record<StoreTable, string>> = {
  farmers: "farmer_code",
  farm_plots: "farm_code",
  soil_samples: "sample_code",
  pest_scans: "scan_code",
};

function withCode(table: StoreTable, row: Record<string, unknown> | null): StoredRow | null {
  if (!row) return null;
  const column = CODE_COLUMN[table];
  return { ...(row as StoredRow), code: column ? ((row[column] as string | null) ?? null) : null };
}

/**
 * SyncStore over the caller's Supabase client: every read and write runs
 * under the caller's RLS. Untyped because the table is chosen per item.
 */
export function supabaseStore(db: SupabaseClient): SyncStore {
  return {
    async findByClientUuid(table, clientUuid) {
      const { data } = await db.from(table).select("*").eq("client_uuid", clientUuid).maybeSingle();
      return withCode(table, data);
    },
    async findById(table, id) {
      const { data } = await db.from(table).select("*").eq("id", id).maybeSingle();
      return withCode(table, data);
    },
    async insert(table, row) {
      const { data, error } = await db.from(table).insert(row).select("*").single();
      return { row: withCode(table, data), error: error ? { code: error.code, message: error.message } : null };
    },
    async update(table, id, patch) {
      const { data, error } = await db.from(table).update(patch).eq("id", id).select("*");
      return { row: withCode(table, data?.[0] ?? null), error: error ? { code: error.code, message: error.message } : null };
    },
    async surveyVersion(versionId) {
      const { data } = await db.from("survey_versions").select("definition, published_at").eq("id", versionId).maybeSingle();
      return data ? { definition: data.definition, published: data.published_at !== null } : null;
    },
    async setAssignmentStatus(id, status) {
      const { error } = await db.rpc("set_assignment_status", { p_assignment_id: id, p_status: status });
      return error ? { code: error.code, message: error.message } : null;
    },
    async setCalendarDone(id, done, at) {
      const { error } = await db.rpc("set_calendar_done", { p_entry_id: id, p_done: done, p_at: at ?? undefined });
      return error ? { code: error.code, message: error.message } : null;
    },
  };
}
