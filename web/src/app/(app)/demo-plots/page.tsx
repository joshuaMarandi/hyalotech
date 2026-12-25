import type { Metadata } from "next";
import { DemoPlotsPage } from "@/components/demo-plots/demo-plots-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Demo plots" };

export default async function Page() {
  await requirePermission("demo_plots", "view");
  return <DemoPlotsPage />;
}
