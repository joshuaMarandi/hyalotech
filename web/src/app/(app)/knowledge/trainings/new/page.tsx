import { TrainingsPage } from "@/components/knowledge/trainings-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("trainings", "create");
  return <TrainingsPage mode="page" />;
}
