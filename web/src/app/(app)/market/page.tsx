import type { Metadata } from "next";
import { MarketPage } from "@/components/produce/market-page";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Crop marketplace" };

export default async function Page() {
  await requireBuyerPage("produce_listings", "view");
  return <MarketPage />;
}
