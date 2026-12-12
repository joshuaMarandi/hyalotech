import type { Metadata } from "next";
import { ActivitiesPage } from "@/components/farm-management/activities-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Activities" };

export default async function Page() {
  await requirePermission("farm_activities", "view");
  return <ActivitiesPage />;
}
