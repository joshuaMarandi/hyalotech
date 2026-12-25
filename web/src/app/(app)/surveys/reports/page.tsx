import type { Metadata } from "next";
import { SurveyReportsPage } from "@/components/surveys/survey-reports-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Survey reports" };

export default async function Page() {
  await requirePermission("survey_responses", "view");
  return <SurveyReportsPage />;
}
