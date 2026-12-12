import type { Metadata } from "next";
import { ProvidersPage } from "@/components/marketplace/providers-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Financial providers" };

export default async function Page() {
  await requirePermission("financial_providers", "view");
  return <ProvidersPage />;
}
