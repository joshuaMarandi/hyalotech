import type { Metadata } from "next";
import { TicketsPage } from "@/components/knowledge/tickets-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Support" };

export default async function Page() {
  await requirePermission("support_tickets", "view");
  return <TicketsPage />;
}
