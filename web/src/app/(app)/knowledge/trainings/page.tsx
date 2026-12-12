import type { Metadata } from "next";
import { TrainingsPage } from "@/components/knowledge/trainings-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Trainings" };

export default async function Page() {
  await requirePermission("trainings", "view");
  return <TrainingsPage />;
}
