import type { Metadata } from "next";
import { SoilReportsPage } from "@/components/soil/soil-reports-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Soil reports" };

export default async function Page() {
  await requirePermission("soil_reports", "view");
  return <SoilReportsPage />;
}
