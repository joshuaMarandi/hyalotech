import { TicketsPage } from "@/components/knowledge/tickets-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("support_tickets", "create");
  return <TicketsPage mode="dialog" />;
}
