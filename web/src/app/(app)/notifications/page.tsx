import type { Metadata } from "next";
import { NotificationsPage } from "@/components/layout/notifications-page";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Notifications" };

export default async function Page() {
  await requireUser();
  return <NotificationsPage />;
}
