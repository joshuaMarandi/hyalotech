import { FarmsPage } from "@/components/farms/farms-page";
import { requirePermission } from "@/lib/auth";

/** The new-record form, opened over the list. Also used when "New" is chosen from another page. */
export default async function Page() {
  await requirePermission("farms", "create");
  return <FarmsPage creating />;
}
