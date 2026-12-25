import type { Metadata } from "next";
import { BuyerOrdersPage } from "@/components/produce/buyer-pages";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "My orders" };

export default async function Page() {
  await requireBuyerPage("produce_orders", "view");
  return <BuyerOrdersPage />;
}
