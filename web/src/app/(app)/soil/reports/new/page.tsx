import type { Metadata } from "next";
import { SoilReportsPage } from "@/components/soil/soil-reports-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "New soil report" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The reports list with the report form open; "?sample=" preselects an approved sample. */
export default async function Page({ searchParams }: PageProps<"/soil/reports/new">) {
  await requirePermission("soil_reports", "create");
  const { sample } = await searchParams;
  const sampleId = typeof sample === "string" && UUID.test(sample) ? sample : null;
  return <SoilReportsPage startNew sampleId={sampleId} />;
}
