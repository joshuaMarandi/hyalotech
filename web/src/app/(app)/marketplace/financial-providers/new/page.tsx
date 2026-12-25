import { ProvidersPage } from "@/components/marketplace/providers-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("financial_providers", "create");
  return <ProvidersPage mode="page" />;
}
