import type { Metadata } from "next";
import { IrrigationPage } from "@/components/farm-management/irrigation-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Irrigation" };

export default async function Page() {
  await requirePermission("irrigation", "view");
  return <IrrigationPage />;
}
