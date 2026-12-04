import type { Metadata } from "next";
import { AuditPage } from "@/components/admin/audit-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Audit log" };

export default async function Page() {
  await requirePermission("audit_log", "view");
  return <AuditPage />;
}
