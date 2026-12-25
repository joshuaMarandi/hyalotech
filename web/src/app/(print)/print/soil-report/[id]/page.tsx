import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PrintFooter } from "@/components/shared/letterhead";
import { PrintButton } from "@/components/reports/print-button";
import { SoilReportView } from "@/components/soil/soil-report-view";
import { requirePermission } from "@/lib/auth";
import { loadSoilReport } from "@/lib/soil/report-data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Soil report" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Printable soil report, in the order of the client's workbook. The browser's print dialog saves it as PDF. */
export default async function Page({ params }: PageProps<"/print/soil-report/[id]">) {
  await requirePermission("soil_reports", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await loadSoilReport(await createClient(), id);
  if (!data) {
    const t = await getTranslations();
    return <p className="mx-auto mt-10 max-w-3xl p-6 text-sm text-muted-foreground">{t("soilReport.notFound")}</p>;
  }
  return (
    <div className="mx-auto max-w-5xl p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <SoilReportView data={data} />
      <PrintFooter />
    </div>
  );
}
