import type { Metadata } from "next";
import { BuyerSettingsPage } from "@/components/produce/buyer-pages";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  await requireBuyerPage("buyer_profiles", "view");
  return <BuyerSettingsPage />;
}
