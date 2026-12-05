import type { Metadata } from "next";
import { SamplesPage } from "@/components/soil/samples-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Soil reports" };

export default async function Page() {
  await requirePermission("soil_reports", "view");
  return <SamplesPage mode="reports" />;
}
