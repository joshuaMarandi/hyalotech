import { ProductsPage } from "@/components/marketplace/products-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("dealer_products", "create");
  return <ProductsPage mode="page" />;
}
