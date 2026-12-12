import type { Metadata } from "next";
import { PricesPage } from "@/components/marketplace/prices-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Price references" };

export default async function Page() {
  await requirePermission("price_references", "view");
  return <PricesPage />;
}
