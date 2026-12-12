import type { Metadata } from "next";
import { ExpensesPage } from "@/components/finance/expenses-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Expenses" };

export default async function Page() {
  await requirePermission("expenses", "view");
  return <ExpensesPage />;
}
