import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFormatter, getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/reports/print-button";
import { buildExportTable, columnsParam } from "@/lib/api/export-rows";
import { requirePermission } from "@/lib/auth";
import { exportableDatasets, type ExportableDataset } from "@/lib/datasets";
import { paramsToListState, type DatasetDef } from "@/lib/list";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Report" };

const MAX_ROWS = 2000;

/** A printable table of any exportable list. The browser's print dialog saves it as PDF. */
export default async function Page({ params, searchParams }: PageProps<"/print/report/[dataset]">) {
  const { dataset } = await params;
  if (!(dataset in exportableDatasets)) notFound();
  const def = exportableDatasets[dataset as ExportableDataset] as DatasetDef<Record<string, unknown>>;
  await requirePermission(def.module, "export");

  const raw = await searchParams;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") sp.set(k, v);

  const t = await getTranslations();
  const format = await getFormatter();
  // Untyped: dataset tables are chosen at runtime. RLS still applies.
  const db = (await createClient()) as unknown as SupabaseClient;
  const table = await buildExportTable(db, def, paramsToListState(sp), { maxRows: MAX_ROWS, columns: columnsParam(sp) });
  const title = (sp.get("title") ?? "").slice(0, 120) || t("reports.printTitle");

  return (
    <div className="mx-auto bg-background p-6 print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <header className="mb-4 flex items-start justify-between gap-4 border-b pb-3">
        <div>
          <p className="text-sm font-semibold text-primary">{t("common.company")}</p>
          <h1 className="text-xl font-semibold">{title}</h1>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <div>{format.dateTime(new Date(), { dateStyle: "long", timeStyle: "short" })}</div>
          {"error" in table ? null : <div>{t("reports.rowCount", { count: table.body.length })}</div>}
        </div>
      </header>
      {"error" in table ? (
        <p className="text-sm text-destructive">{table.error}</p>
      ) : table.body.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("reports.noRows")}</p>
      ) : (
        <>
          <table className="w-full border-collapse text-[11px] leading-snug">
            <thead>
              <tr>
                {table.headers.map((h, i) => (
                  <th key={i} className="border-b-2 border-foreground/70 px-1.5 py-1 text-left align-bottom font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.body.map((r, i) => (
                <tr key={i} className="break-inside-avoid border-b">
                  {r.map((c, j) => (
                    <td key={j} className={typeof c === "number" ? "px-1.5 py-1 text-right tabular-nums" : "px-1.5 py-1"}>
                      {c === null || c === undefined ? "" : typeof c === "number" ? format.number(c) : c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {table.truncated ? <p className="mt-3 text-xs text-muted-foreground">{t("reports.truncated", { count: MAX_ROWS })}</p> : null}
        </>
      )}
    </div>
  );
}
