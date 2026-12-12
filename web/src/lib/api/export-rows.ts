import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocale, getTranslations } from "next-intl/server";
import type { Cell } from "@/lib/api/spreadsheet";
import { applyListQuery, type DatasetDef, type ListState } from "@/lib/list";

const BATCH = 1000;

export type ExportTable = { headers: string[]; body: Cell[][]; truncated: boolean };

/**
 * Reads every row of a dataset that the list state selects (RLS applies) and
 * turns it into translated headers and cells. `columns`, when given, keeps
 * only the export columns whose header key is listed, in the dataset's order.
 */
export async function buildExportTable(
  db: SupabaseClient,
  def: DatasetDef<Record<string, unknown>>,
  state: Pick<ListState, "q" | "sort" | "filters">,
  opts: { maxRows: number; columns?: string[] },
): Promise<ExportTable | { error: string }> {
  const rows: Record<string, unknown>[] = [];
  let truncated = false;
  for (let from = 0; from < opts.maxRows; from += BATCH) {
    const base = db.from(def.table).select(def.select as "*");
    const to = Math.min(from + BATCH, opts.maxRows) - 1;
    const { data, error } = await applyListQuery<typeof base, Record<string, unknown>>(base, def, state).range(from, to);
    if (error) return { error: error.message };
    rows.push(...(data as Record<string, unknown>[]));
    if (!data || data.length < to - from + 1) break;
    if (to + 1 >= opts.maxRows) truncated = true;
  }

  const t = await getTranslations();
  // Header keys are declared per dataset; next-intl typing cannot see dynamic keys.
  const translate = (key: string) => t(key as never);
  const extra = def.extraExportColumns ? await def.extraExportColumns(db, state, { locale: await getLocale(), translate }) : [];
  let columns = [...def.exportColumns, ...extra];
  if (opts.columns && opts.columns.length > 0) {
    const keep = new Set(opts.columns);
    const picked = columns.filter((c) => keep.has(c.header));
    if (picked.length > 0) columns = picked;
  }
  return {
    headers: columns.map((c) => (c.rawHeader ? c.header : translate(c.header))),
    body: rows.map((r) => columns.map((c) => c.value(r))),
    truncated,
  };
}

/** `cols=a,b,c` from a URL: the header keys of the columns to keep. */
export function columnsParam(p: URLSearchParams): string[] | undefined {
  const v = p.get("cols");
  return v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
}
