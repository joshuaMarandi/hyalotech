import type { Metadata } from "next";
import { SuppliersPage } from "@/components/produce/suppliers-page";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Saved suppliers" };

export default async function Page() {
  await requireBuyerPage("saved_suppliers", "view");
  return <SuppliersPage saved />;
}
