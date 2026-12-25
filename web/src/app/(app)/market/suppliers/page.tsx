import type { Metadata } from "next";
import { SuppliersPage } from "@/components/produce/suppliers-page";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Find suppliers" };

export default async function Page() {
  await requireBuyerPage("produce_listings", "view");
  return <SuppliersPage />;
}
