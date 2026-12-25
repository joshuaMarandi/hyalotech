import type { Metadata } from "next";
import { RequestsPage } from "@/components/produce/requests-page";
import { requireStaffPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Buyer requests" };

export default async function Page() {
  await requireStaffPage("purchase_requests", "view");
  return <RequestsPage side="staff" />;
}
