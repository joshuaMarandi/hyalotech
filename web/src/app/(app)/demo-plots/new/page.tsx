import type { Metadata } from "next";
import { DemoPlotsPage } from "@/components/demo-plots/demo-plots-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "New demo plot" };

/** A direct visit or refresh of the "new" address: the registration form as a page. */
export default async function Page() {
  await requirePermission("demo_plots", "create");
  return <DemoPlotsPage mode="page" />;
}
