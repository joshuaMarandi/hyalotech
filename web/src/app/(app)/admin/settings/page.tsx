import type { Metadata } from "next";
import { SettingsPage } from "@/components/admin/settings/settings-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

export default async function Page({ searchParams }: PageProps<"/admin/settings">) {
  await requirePermission("settings", "view");
  const { tab } = await searchParams;
  return <SettingsPage initialTab={typeof tab === "string" ? tab : undefined} />;
}
