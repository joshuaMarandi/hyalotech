import type { Metadata } from "next";
import { RequestsPage } from "@/components/produce/requests-page";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "My purchase requests" };

export default async function Page() {
  await requireBuyerPage("purchase_requests", "view");
  return <RequestsPage side="buyer" />;
}
