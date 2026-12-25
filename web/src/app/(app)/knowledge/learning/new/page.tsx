import { LearningPage } from "@/components/knowledge/learning-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("learning_resources", "create");
  return <LearningPage mode="page" />;
}
