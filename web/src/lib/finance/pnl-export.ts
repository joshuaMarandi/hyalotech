import { PNL_DIMS, pnlLineLabel, type PnlReport } from "./pnl";

type T = (key: string, values?: Record<string, string | number>) => string;
export type PnlSection = { title: string; headers: string[]; rows: (string | number | null)[][]; numeric: number[] };

/**
 * The report as titled tables, shared by the Excel workbook and the printed
 * page so both show the same figures in the same order. Amounts are TZS.
 */
export function pnlSections(r: PnlReport, t: T, sw: boolean): PnlSection[] {
  const words = { whole: t("finance.pnl.wholeFarmLine"), none: t("finance.pnl.notForFarm"), unknown: t("finance.pnl.unknown") };
  const tot = r.totals;
  const sections: PnlSection[] = [
    {
      title: t("finance.pnl.summary"),
      headers: [t("finance.pnl.line"), t("finance.pnl.amount")],
      numeric: [1],
      rows: [
        [t("finance.pnl.revenue"), tot.revenue],
        [t("finance.pnl.received"), tot.received],
        [t("finance.pnl.owed"), tot.owed],
        [t("finance.pnl.expenses"), tot.expenses],
        [t("finance.pnl.interestIncluded"), tot.interest],
        [tot.net < 0 ? t("finance.pnl.loss") : t("finance.pnl.profit"), tot.net],
        [t("finance.pnl.marginPct"), tot.margin_pct],
        [t("finance.pnl.unsoldKg"), tot.unsold_kg],
      ],
    },
  ];
  for (const dim of PNL_DIMS) {
    const lines = r.breakdown.filter((b) => b.dim === dim);
    if (lines.length === 0) continue;
    sections.push({
      title: t("finance.pnl.byDim", { dim: t(`finance.pnl.dims.${dim}`) }),
      headers: [t(`finance.pnl.dims.${dim}`), t("finance.pnl.revenue"), t("finance.pnl.received"), t("finance.pnl.expenses"), t("finance.pnl.net"), t("finance.pnl.marginPct")],
      numeric: [1, 2, 3, 4, 5],
      rows: lines.map((l) => [pnlLineLabel(l, sw, words), l.revenue, l.received, l.expenses, l.net, l.margin_pct]),
    });
  }
  if (r.categories.length > 0) {
    sections.push({
      title: t("finance.pnl.byCategory"),
      headers: [t("finance.pnl.category"), t("finance.pnl.amount")],
      numeric: [1],
      rows: r.categories.map((c) => [
        c.code === "loan_interest" ? t("finance.pnl.loanInterest") : c.code === "uncategorised" ? t("finance.pnl.uncategorised") : ((sw ? c.name_sw : c.name_en) ?? c.name_en ?? c.code),
        c.amount,
      ]),
    });
  }
  if (r.months.length > 0) {
    sections.push({
      title: t("finance.pnl.trend"),
      headers: [t("finance.pnl.month"), t("finance.pnl.revenue"), t("finance.pnl.expenses"), t("finance.pnl.net")],
      numeric: [1, 2, 3],
      rows: r.months.map((m) => [m.month, m.revenue, m.expenses, m.net]),
    });
  }
  if (r.stock.length > 0) {
    sections.push({
      title: t("finance.pnl.stockTitle"),
      headers: [t("finance.fields.crop"), t("finance.pnl.remainingKg")],
      numeric: [1],
      rows: r.stock.map((s) => [(sw ? s.name_sw : s.name_en) ?? s.name_en ?? s.crop ?? words.unknown, s.remaining_kg]),
    });
  }
  return sections;
}
