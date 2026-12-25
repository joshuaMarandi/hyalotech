import type { SupabaseClient } from "@supabase/supabase-js";
import { rangeFromParams } from "@/lib/date-range";

/** Profit and loss figures from finance_pnl_report (migration 0032). Amounts in TZS. */
export type PnlTotals = {
  revenue: number;
  received: number;
  owed: number;
  expenses: number;
  interest: number;
  net: number;
  margin_pct: number | null;
  unsold_kg: number;
};
export type PnlDim = "farm" | "plot" | "crop" | "season";
export type PnlLine = {
  dim: PnlDim;
  key: string;
  label: string | null;
  label_sw: string | null;
  revenue: number;
  received: number;
  expenses: number;
  net: number;
  margin_pct: number | null;
};
export type PnlReport = {
  totals: PnlTotals;
  breakdown: PnlLine[];
  categories: { code: string | null; name_en: string | null; name_sw: string | null; amount: number }[];
  months: { month: string; revenue: number; expenses: number; net: number }[];
  stock: { crop: string | null; name_en: string | null; name_sw: string | null; remaining_kg: number }[];
};

export const PNL_DIMS: PnlDim[] = ["farm", "plot", "crop", "season"];
/** Address parameters the report reads besides the date range. */
export const PNL_FILTERS = ["farmer", "farm", "crop", "season", "region"] as const;

type Params = { get(name: string): string | null } | Record<string, string | string[] | undefined>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function read(params: Params, name: string): string | null {
  if (typeof (params as { get?: unknown }).get === "function") return (params as { get(n: string): string | null }).get(name);
  const v = (params as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

/** The report's arguments from the page address; unknown or malformed values are dropped. */
export function pnlArgs(params: Params) {
  const range = rangeFromParams(params, "this_year");
  const id = (k: string) => {
    const v = read(params, k);
    return v && UUID.test(v) ? v : null;
  };
  const text = (k: string) => {
    const v = read(params, k);
    return v && /^[\w-]{1,40}$/.test(v) ? v : null;
  };
  const region = read(params, "region");
  return {
    p_from: range.from,
    p_to: range.to,
    p_farmer: id("farmer"),
    p_farm: id("farm"),
    p_crop: text("crop"),
    p_season: text("season"),
    p_region: region && /^\d{1,6}$/.test(region) ? Number(region) : null,
  };
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function loadPnl(supabase: SupabaseClient, args: ReturnType<typeof pnlArgs>): Promise<PnlReport> {
  const { data, error } = await supabase.rpc("finance_pnl_report", args);
  if (error) throw error;
  const r = (data ?? {}) as Partial<PnlReport>;
  const t = (r.totals ?? {}) as Partial<PnlTotals>;
  return {
    totals: {
      revenue: num(t.revenue),
      received: num(t.received),
      owed: num(t.owed),
      expenses: num(t.expenses),
      interest: num(t.interest),
      net: num(t.net),
      margin_pct: t.margin_pct === null || t.margin_pct === undefined ? null : Number(t.margin_pct),
      unsold_kg: num(t.unsold_kg),
    },
    breakdown: (r.breakdown ?? []).map((b) => ({ ...b, revenue: num(b.revenue), received: num(b.received), expenses: num(b.expenses), net: num(b.net) })),
    categories: (r.categories ?? []).map((c) => ({ ...c, amount: num(c.amount) })),
    months: (r.months ?? []).map((m) => ({ ...m, revenue: num(m.revenue), expenses: num(m.expenses), net: num(m.net) })),
    stock: (r.stock ?? []).map((s) => ({ ...s, remaining_kg: num(s.remaining_kg) })),
  };
}

/** Display name for a breakdown line, a category or a crop, in the reader's language. */
export function pnlLineLabel(line: Pick<PnlLine, "dim" | "key" | "label" | "label_sw">, sw: boolean, words: { whole: string; none: string; unknown: string }): string {
  if (line.key === "whole" || line.key.startsWith("whole:")) return line.key === "whole" ? words.whole : `${line.label ?? ""} / ${words.whole}`;
  if (line.key === "none") return words.none;
  if (line.key === "unknown") return words.unknown;
  if (line.dim === "season") return line.key;
  return (sw ? line.label_sw : null) ?? line.label ?? line.key;
}
