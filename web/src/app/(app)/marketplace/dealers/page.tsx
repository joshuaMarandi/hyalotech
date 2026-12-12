import type { Metadata } from "next";
import { DealersPage } from "@/components/marketplace/dealers-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Agro-dealers" };

export default async function Page() {
  await requirePermission("agro_dealers", "view");
  return <DealersPage />;
}
