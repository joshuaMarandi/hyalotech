import type { Metadata } from "next";
import { HarvestsPage } from "@/components/finance/harvests-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Harvests" };

export default async function Page() {
  await requirePermission("harvests", "view");
  return <HarvestsPage />;
}
