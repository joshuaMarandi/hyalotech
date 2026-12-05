import type { Metadata } from "next";
import { PesticidesPage } from "@/components/crop-protection/pesticides-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Pesticides" };

export default async function Page() {
  await requirePermission("pesticides", "view");
  return <PesticidesPage />;
}
