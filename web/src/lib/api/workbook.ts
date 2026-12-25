import type ExcelJS from "exceljs";

const PRIMARY = "FF0C1D4E";

export type Cell = string | number | null;

/** Neutralises spreadsheet formula injection in text cells. */
const safe = (v: Cell): Cell => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** A worksheet with a frozen, brand-coloured header row and fitted columns. */
export function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: Cell[][]) {
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r.map(safe));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PRIMARY } };
  headers.forEach((h, i) => {
    const longest = Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(60, Math.max(10, longest + 2));
  });
  return ws;
}

