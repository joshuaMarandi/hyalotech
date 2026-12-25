import { ProvidersPage } from "@/components/marketplace/providers-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("financial_providers", "create");
  return <ProvidersPage mode="dialog" />;
}
