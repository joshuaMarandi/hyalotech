import type { Metadata } from "next";
import { ProduceOrdersPage } from "@/components/produce/orders-page";
import { requireStaffPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Produce orders" };

export default async function Page() {
  await requireStaffPage("produce_orders", "view");
  return <ProduceOrdersPage side="farmer" />;
}
