import type { Metadata } from "next";
import { BuyersPage } from "@/components/admin/buyers-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Buyers" };

export default async function Page() {
  await requirePermission("buyer_profiles", "view");
  return <BuyersPage />;
}
