import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type ImportIssue = { row: number; column?: string; key: string; params?: Record<string, string | number> };

export type ImportColumn = { key: string; required: boolean; example: string; hintKey: string };

export type ImportDef<Insert, Lookups> = {
  module: string;
  sheetName: string;
  columns: ImportColumn[];
  /** Loads reference data once per file (RLS applies). */
  load(db: SupabaseClient<Database>, records: Record<string, string>[]): Promise<Lookups>;
  /** Validates one record; row is the spreadsheet row number. */
  validate(record: Record<string, string>, row: number, lookups: Lookups): { value?: Insert; issues: ImportIssue[] };
  /** Checks across rows and against existing data (duplicates). */
  crossCheck?(values: { row: number; value: Insert }[], lookups: Lookups, db: SupabaseClient<Database>): Promise<ImportIssue[]>;
  insert(db: SupabaseClient<Database>, values: Insert[]): Promise<{ created: number; error?: string }>;
  /** Extra sheets for the template (lookups). */
  templateSheets?(db: SupabaseClient<Database>): Promise<{ name: string; headers: string[]; rows: (string | number)[][] }[]>;
};

export const MAX_IMPORT_ROWS = 5000;

export const norm = (s: string | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
