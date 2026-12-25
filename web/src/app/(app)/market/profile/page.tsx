import type { Metadata } from "next";
import { BusinessProfilePage } from "@/components/produce/buyer-pages";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Business profile" };

export default async function Page() {
  await requireBuyerPage("buyer_profiles", "view");
  return <BusinessProfilePage />;
}
