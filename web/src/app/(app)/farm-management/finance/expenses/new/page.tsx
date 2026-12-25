import { ExpensesPage } from "@/components/finance/expenses-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("expenses", "create");
  return <ExpensesPage mode="page" />;
}
