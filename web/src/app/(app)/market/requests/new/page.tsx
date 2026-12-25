import { RequestsPage } from "@/components/produce/requests-page";
import { requireBuyerPage } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requireBuyerPage("purchase_requests", "create");
  return <RequestsPage side="buyer" mode="page" />;
}
