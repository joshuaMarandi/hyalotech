import { DealersPage } from "@/components/marketplace/dealers-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("agro_dealers", "create");
  return <DealersPage mode="dialog" />;
}
