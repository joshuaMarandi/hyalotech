import { DealersPage } from "@/components/marketplace/dealers-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("agro_dealers", "create");
  return <DealersPage mode="page" />;
}
