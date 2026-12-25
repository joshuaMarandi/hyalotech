import { RequestsPage } from "@/components/produce/requests-page";
import { requireBuyerPage } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requireBuyerPage("purchase_requests", "create");
  return <RequestsPage side="buyer" mode="dialog" />;
}
