import type { Metadata } from "next";
import { OrdersPage } from "@/components/marketplace/orders-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Orders" };

export default async function Page() {
  await requirePermission("orders", "view");
  return <OrdersPage />;
}
