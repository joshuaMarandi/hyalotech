import type { Metadata } from "next";
import { ListingsPage } from "@/components/produce/listings-page";
import { requireStaffPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Produce listings" };

export default async function Page() {
  await requireStaffPage("produce_listings", "view");
  return <ListingsPage />;
}
