import type { Metadata } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Letterhead, PrintFooter } from "@/components/shared/letterhead";
import { PrintButton } from "@/components/reports/print-button";
import { requirePermission } from "@/lib/auth";
import { loadPnl, pnlArgs } from "@/lib/finance/pnl";
import { pnlSections } from "@/lib/finance/pnl-export";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Profit and loss" };

/** Printable profit and loss for the same range and filters as the page. The browser's print dialog saves it as PDF. */
export default async function Page({ searchParams }: PageProps<"/print/pnl">) {
  await requirePermission("finance", "export");
  const args = pnlArgs(await searchParams);
  const t = (await getTranslations()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const sw = (await getLocale()) === "sw";
  const format = await getFormatter();
  let sections;
  try {
    sections = pnlSections(await loadPnl((await createClient()) as unknown as SupabaseClient, args), t, sw);
  } catch {
    return <p className="mx-auto mt-10 max-w-3xl p-6 text-sm text-muted-foreground">{t("finance.pnl.loadError")}</p>;
  }
  const day = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00`), { dateStyle: "medium" }) : "");
  const period = args.p_from || args.p_to ? `${day(args.p_from)} - ${day(args.p_to)}` : t("finance.pnl.allDates");
  const cell = (v: string | number | null, numeric: boolean) =>
    v === null ? "-" : numeric && typeof v === "number" ? format.number(v, { maximumFractionDigits: 1 }) : String(v);

  return (
    <div className="mx-auto max-w-5xl p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <Letterhead
        title={t("finance.pnl.title")}
        meta={
          <>
            <p>
              {t("finance.pnl.period")}: {period}
            </p>
            <p>{t("finance.pnl.amountsIn")}</p>
          </>
        }
      />
      <div className="space-y-6">
        {sections.map((s) => (
          <section key={s.title} className="break-inside-avoid">
            <h2 className="mb-2 text-sm font-semibold text-primary">{s.title}</h2>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b bg-muted/50">
                  {s.headers.map((h, i) => (
                    <th key={h} className={`px-2 py-1.5 font-medium ${s.numeric.includes(i) ? "text-right" : "text-left"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r, ri) => (
                  <tr key={ri} className="border-b last:border-0">
                    {r.map((v, i) => (
                      <td key={i} className={`px-2 py-1 ${s.numeric.includes(i) ? "text-right tabular-nums" : ""}`}>
                        {cell(v, s.numeric.includes(i))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
        <p className="text-[11px] text-muted-foreground">{t("finance.pnl.printNote")}</p>
      </div>
      <PrintFooter />
    </div>
  );
}
