/**
 * The page date filter. One per page, kept in the address as `?period=...`
 * or `?from=YYYY-MM-DD&to=YYYY-MM-DD`, read on the server and in the browser.
 * Dates are local calendar days; weeks start on Monday.
 */

export const PERIODS = [
  "today",
  "last_3_days",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "this_quarter",
  "this_year",
  "past_6_months",
  "all",
] as const;

export type Period = (typeof PERIODS)[number];

/** A resolved range. `from`/`to` are inclusive ISO dates; both empty means all dates. */
export type DateRange = { period: Period | "custom" | "month" | "year"; from: string | null; to: string | null };

type Params = { get(name: string): string | null } | Record<string, string | string[] | undefined>;

const read = (params: Params, name: string): string | null => {
  if (typeof (params as { get?: unknown }).get === "function") return (params as { get(n: string): string | null }).get(name);
  const v = (params as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Start and end (inclusive) of a named period, relative to `today`. */
export function periodRange(period: Period, today: Date = new Date()): { from: string | null; to: string | null } {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const y = t.getFullYear();
  const m = t.getMonth();
  const monday = addDays(t, -((t.getDay() + 6) % 7));
  switch (period) {
    case "today":
      return { from: isoDay(t), to: isoDay(t) };
    case "last_3_days":
      return { from: isoDay(addDays(t, -2)), to: isoDay(t) };
    case "this_week":
      return { from: isoDay(monday), to: isoDay(addDays(monday, 6)) };
    case "last_week":
      return { from: isoDay(addDays(monday, -7)), to: isoDay(addDays(monday, -1)) };
    case "this_month":
      return { from: isoDay(new Date(y, m, 1)), to: isoDay(new Date(y, m + 1, 0)) };
    case "last_month":
      return { from: isoDay(new Date(y, m - 1, 1)), to: isoDay(new Date(y, m, 0)) };
    case "this_quarter": {
      const q = Math.floor(m / 3) * 3;
      return { from: isoDay(new Date(y, q, 1)), to: isoDay(new Date(y, q + 3, 0)) };
    }
    case "this_year":
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case "past_6_months":
      return { from: isoDay(new Date(y, m - 6, t.getDate())), to: isoDay(t) };
    case "all":
      return { from: null, to: null };
  }
}

/**
 * The range in force for a page. Order: custom from/to, a month (`?month=YYYY-MM`),
 * a year (`?year=YYYY`), a named period, then the page's default.
 */
export function rangeFromParams(params: Params, fallback: Period = "all", today?: Date): DateRange {
  const from = read(params, "from");
  const to = read(params, "to");
  if ((from && ISO.test(from)) || (to && ISO.test(to))) {
    const f = from && ISO.test(from) ? from : null;
    const tt = to && ISO.test(to) ? to : null;
    // A reversed range is swapped rather than refused.
    return f && tt && f > tt ? { period: "custom", from: tt, to: f } : { period: "custom", from: f, to: tt };
  }
  const month = read(params, "month");
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [yy, mm] = month.split("-").map(Number);
    return { period: "month", from: `${month}-01`, to: isoDay(new Date(yy, mm, 0)) };
  }
  const year = read(params, "year");
  if (year && /^\d{4}$/.test(year)) return { period: "year", from: `${year}-01-01`, to: `${year}-12-31` };
  const named = read(params, "period");
  const period = (PERIODS as readonly string[]).includes(named ?? "") ? (named as Period) : fallback;
  return { period, ...periodRange(period, today) };
}

/** Query string for a choice, keeping other parameters. */
export function withRange(current: URLSearchParams, choice: { period?: Period; from?: string; to?: string; month?: string; year?: string }): string {
  const p = new URLSearchParams(current);
  for (const k of ["period", "from", "to", "month", "year"]) p.delete(k);
  if (choice.from || choice.to) {
    if (choice.from) p.set("from", choice.from);
    if (choice.to) p.set("to", choice.to);
  } else if (choice.month) p.set("month", choice.month);
  else if (choice.year) p.set("year", choice.year);
  else if (choice.period) p.set("period", choice.period);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** List filter keys that carry the page range into a dataset query (see applyListQuery). */
export const RANGE_FROM = "period_from";
export const RANGE_TO = "period_to";
