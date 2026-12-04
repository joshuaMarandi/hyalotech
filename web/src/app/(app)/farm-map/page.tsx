import type { Metadata } from "next";
import { FarmMapPage } from "@/components/farms/farm-map-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Farm map" };

export default async function Page() {
  await requirePermission("farm_map", "view");
  return <FarmMapPage />;
}
