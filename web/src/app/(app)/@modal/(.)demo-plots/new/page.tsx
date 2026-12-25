import { DemoPlotsPage } from "@/components/demo-plots/demo-plots-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the registration form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("demo_plots", "create");
  return <DemoPlotsPage mode="dialog" />;
}
