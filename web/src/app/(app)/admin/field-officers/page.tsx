import type { Metadata } from "next";
import { OfficersPage } from "@/components/admin/officers-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Field officers" };

export default async function Page() {
  await requirePermission("field_officers", "view");
  return <OfficersPage />;
}
