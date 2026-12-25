/**
 * Server-side list queries shared by every list page (browser) and the export
 * endpoint (server). A dataset definition describes how search, filters and
 * sorting map onto a PostgREST query; RLS limits the rows in both places.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type SortState = { id: string; desc: boolean };

export type ListState = {
  q: string;
  page: number; // 0-based
  pageSize: number;
  sort: SortState | null;
  filters: Record<string, string | undefined>;
};

export const PAGE_SIZES = [10, 25, 50, 100] as const;

export const defaultListState = (sort: SortState | null = null): ListState => ({
  q: "",
  page: 0,
  pageSize: 25,
  sort,
  filters: {},
});

/** The subset of the supabase-js filter builder that list queries use. */
export interface ListQuery<Self> {
  or(filters: string): Self;
  eq(column: string, value: string | number | boolean): Self;
  is(column: string, value: null | boolean): Self;
  not(column: string, operator: string, value: unknown): Self;
  gt(column: string, value: string | number): Self;
  in(column: string, values: readonly (string | number)[]): Self;
  gte(column: string, value: string | number): Self;
  lte(column: string, value: string | number): Self;
  contains(column: string, value: string[]): Self;
  order(column: string, options: { ascending: boolean; nullsFirst?: boolean; referencedTable?: string }): Self;
  range(from: number, to: number): Self;
}

export type FilterFn = <Q extends ListQuery<Q>>(query: Q, value: string) => Q;

export type ExportColumn<Row> = {
  /** i18n key, resolved by the export route (or literal text when rawHeader is set) */
  header: string;
  rawHeader?: boolean;
  value: (row: Row) => string | number | null | undefined;
};

export type ExportContext = { locale: string; translate: (key: string) => string };

export type DatasetDef<Row> = {
  /** Permission module used for view and export checks */
  module: string;
  table: string;
  select: string;
  /** Columns searched with ilike for the free-text box */
  search: string[];
  filters: Record<string, FilterFn>;
  /** sort id -> column (or "table(column)" for embedded resources) */
  sortable: Record<string, string>;
  defaultSort: SortState;
  softDelete?: boolean;
  /** Date column the page date filter applies to; lists without one ignore it. */
  dateKey?: string;
  /** Period used when the address names none (default: all dates). */
  defaultPeriod?: import("./date-range").Period;
  exportColumns: ExportColumn<Row>[];
  /** File name stem for exports */
  exportName: string;
  /**
   * Extra columns that depend on the filters (for example one column per
   * question when responses are filtered to one survey). Runs on the server
   * with the caller's client, so RLS applies.
   */
  extraExportColumns?: (db: SupabaseClient, state: Pick<ListState, "q" | "sort" | "filters">, ctx: ExportContext) => Promise<ExportColumn<Row>[]>;
};

/** Escapes a search term for a PostgREST or() filter value. */
export function escapeSearch(q: string): string {
  return q.replace(/[%_\]/g, (c) => `\${c}`).replace(/[,()]/g, " ").trim();
}

export function applyListQuery<Q extends ListQuery<Q>, Row>(
  query: Q,
  def: DatasetDef<Row>,
  state: Pick<ListState, "q" | "sort" | "filters">,
): Q {
  let q = query;
  if (def.softDelete && state.filters.archived !== "1") q = q.is("deleted_at", null);
  if (def.softDelete && state.filters.archived === "1") q = q.not("deleted_at", "is", null);

  const term = escapeSearch(state.q);
  if (term && def.search.length) {
    q = q.or(def.search.map((c) => `${c}.ilike.%${term}%`).join(","));
  }
  if (def.dateKey) {
    const from = state.filters.period_from;
    const to = state.filters.period_to;
    // Timestamp columns compare against the start of the next day for "to".
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) q = q.gte(def.dateKey, from);
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) q = q.lte(def.dateKey, `${to}T23:59:59.999`);
  }
  for (const [key, value] of Object.entries(state.filters)) {
    const fn = def.filters[key];
    if (fn && value) q = fn(q, value);
  }
  const sort = state.sort && def.sortable[state.sort.id] ? state.sort : def.defaultSort;
  const column = def.sortable[sort.id];
  const embedded = /^(\w+)\((\w+)\)$/.exec(column);
  q = embedded
    ? q.order(embedded[2], { ascending: !sort.desc, referencedTable: embedded[1] })
    : q.order(column, { ascending: !sort.desc, nullsFirst: false });
  // Stable order for pagination.
  if (column !== "id") q = q.order("id", { ascending: true });
  return q;
}

export function pageRange(state: Pick<ListState, "page" | "pageSize">): [number, number] {
  const from = state.page * state.pageSize;
  return [from, from + state.pageSize - 1];
}

/** Serialises list state for export URLs. */
export function listStateToParams(state: ListState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.sort) p.set("sort", `${state.sort.id}.${state.sort.desc ? "desc" : "asc"}`);
  for (const [k, v] of Object.entries(state.filters)) if (v) p.set(`f.${k}`, v);
  return p;
}

export function paramsToListState(p: URLSearchParams): Pick<ListState, "q" | "sort" | "filters"> {
  const filters: Record<string, string> = {};
  p.forEach((v, k) => {
    if (k.startsWith("f.")) filters[k.slice(2)] = v;
  });
  const [id, dir] = (p.get("sort") ?? "").split(".");
  return { q: p.get("q") ?? "", sort: id ? { id, desc: dir === "desc" } : null, filters };
}

