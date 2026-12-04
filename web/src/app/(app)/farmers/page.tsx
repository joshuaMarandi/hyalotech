import type { Metadata } from "next";
import { FarmersPage } from "@/components/farmers/farmers-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Farmers" };

export default async function Page() {
  await requirePermission("farmers", "view");
  return <FarmersPage />;
}
