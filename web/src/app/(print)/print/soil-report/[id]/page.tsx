import type { Metadata } from "next";
import { PrintSoilReport } from "@/components/soil/print-soil-report";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Soil report" };

/** Printable soil report. The browser's print dialog saves it as PDF. */
export default async function Page({ params }: PageProps<"/print/soil-report/[id]">) {
  await requirePermission("soil_reports", "view");
  const { id } = await params;
  return <PrintSoilReport id={id} />;
}
