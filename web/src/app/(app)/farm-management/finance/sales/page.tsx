import type { Metadata } from "next";
import { SalesPage } from "@/components/finance/sales-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Sales" };

export default async function Page() {
  await requirePermission("harvests", "view");
  return <SalesPage />;
}
