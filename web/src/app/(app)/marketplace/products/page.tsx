import type { Metadata } from "next";
import { ProductsPage } from "@/components/marketplace/products-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Products" };

export default async function Page() {
  await requirePermission("dealer_products", "view");
  return <ProductsPage />;
}
