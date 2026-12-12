import type { Metadata } from "next";
import { FinancePage } from "@/components/finance/finance-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Finance" };

export default async function Page() {
  await requirePermission("finance", "view");
  return <FinancePage />;
}
