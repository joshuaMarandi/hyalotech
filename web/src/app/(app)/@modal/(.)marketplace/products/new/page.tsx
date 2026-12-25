import { ProductsPage } from "@/components/marketplace/products-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("dealer_products", "create");
  return <ProductsPage mode="dialog" />;
}
