import { TrainingsPage } from "@/components/knowledge/trainings-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("trainings", "create");
  return <TrainingsPage mode="dialog" />;
}
