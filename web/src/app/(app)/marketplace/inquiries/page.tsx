import type { Metadata } from "next";
import { InquiriesPage } from "@/components/produce/inquiries-page";
import { requireStaffPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Buyer inquiries" };

export default async function Page() {
  await requireStaffPage("produce_inquiries", "view");
  return <InquiriesPage side="farmer" />;
}
