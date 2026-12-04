import type { Metadata } from "next";
import { SettingsPage } from "@/components/admin/settings/settings-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  await requirePermission("settings", "view");
  return <SettingsPage />;
}
