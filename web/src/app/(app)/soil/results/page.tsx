import type { Metadata } from "next";
import { SamplesPage } from "@/components/soil/samples-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Lab results" };

export default async function Page() {
  await requirePermission("soil_results", "view");
  return <SamplesPage mode="lab" />;
}
