import { PricesPage } from "@/components/marketplace/prices-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("price_references", "create");
  return <PricesPage mode="dialog" />;
}
