import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SoilReportRecord } from "@/components/soil/soil-report-record";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Soil report" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/soil/reports/[id]">) {
  await requirePermission("soil_reports", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <SoilReportRecord id={id} />;
}
