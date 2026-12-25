import { SalesPage } from "@/components/finance/sales-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("harvests", "create");
  return <SalesPage mode="dialog" />;
}
