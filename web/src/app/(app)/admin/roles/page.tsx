import type { Metadata } from "next";
import { RolesPage } from "@/components/admin/roles-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Roles and permissions" };

export default async function Page() {
  await requirePermission("roles", "view");
  return <RolesPage />;
}
