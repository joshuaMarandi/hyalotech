import { PricesPage } from "@/components/marketplace/prices-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("price_references", "create");
  return <PricesPage mode="page" />;
}
