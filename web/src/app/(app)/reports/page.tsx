import type { Metadata } from "next";
import { ReportsPage } from "@/components/reports/reports-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Reports" };

export default async function Page() {
  await requirePermission("reports", "view");
  return <ReportsPage />;
}
