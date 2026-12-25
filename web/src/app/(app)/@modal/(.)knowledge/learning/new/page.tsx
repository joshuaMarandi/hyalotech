import { LearningPage } from "@/components/knowledge/learning-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("learning_resources", "create");
  return <LearningPage mode="dialog" />;
}
