import type { Metadata } from "next";
import { SurveysPage } from "@/components/surveys/surveys-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Surveys" };

export default async function Page() {
  await requirePermission("surveys", "view");
  return <SurveysPage />;
}
