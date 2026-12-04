import type { Metadata } from "next";
import { UsersPage } from "@/components/admin/users-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Users" };

export default async function Page() {
  await requirePermission("users", "view");
  return <UsersPage />;
}
