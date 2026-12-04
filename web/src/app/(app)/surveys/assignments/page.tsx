import type { Metadata } from "next";
import { AssignmentsPage } from "@/components/surveys/assignments-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Survey assignments" };

export default async function Page() {
  await requirePermission("survey_assignments", "view");
  return <AssignmentsPage />;
}
