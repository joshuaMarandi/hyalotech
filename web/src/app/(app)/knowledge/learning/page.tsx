import type { Metadata } from "next";
import { LearningPage } from "@/components/knowledge/learning-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Learning centre" };

export default async function Page() {
  await requirePermission("learning_resources", "view");
  return <LearningPage />;
}
