import { ExpensesPage } from "@/components/finance/expenses-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("expenses", "create");
  return <ExpensesPage mode="dialog" />;
}
