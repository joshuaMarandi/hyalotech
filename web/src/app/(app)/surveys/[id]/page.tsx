import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SurveyBuilder } from "@/components/surveys/builder/survey-builder";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Questionnaire builder" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/surveys/[id]">) {
  await requirePermission("surveys", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <SurveyBuilder surveyId={id} />;
}
