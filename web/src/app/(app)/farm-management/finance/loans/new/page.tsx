import { LoansPage } from "@/components/finance/loans-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("loans", "create");
  return <LoansPage mode="page" />;
}
