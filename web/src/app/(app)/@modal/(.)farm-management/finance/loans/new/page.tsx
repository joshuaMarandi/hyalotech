import { LoansPage } from "@/components/finance/loans-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("loans", "create");
  return <LoansPage mode="dialog" />;
}
