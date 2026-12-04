import type { Metadata } from "next";
import { FarmsPage } from "@/components/farms/farms-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Farms" };

export default async function Page() {
  await requirePermission("farms", "view");
  return <FarmsPage />;
}
