import type { Metadata } from "next";
import { LoansPage } from "@/components/finance/loans-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Loans" };

export default async function Page() {
  await requirePermission("loans", "view");
  return <LoansPage />;
}
