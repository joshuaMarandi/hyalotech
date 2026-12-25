import { HarvestsPage } from "@/components/finance/harvests-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("harvests", "create");
  return <HarvestsPage mode="page" />;
}
