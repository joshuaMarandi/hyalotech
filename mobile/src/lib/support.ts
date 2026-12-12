import { supabase } from "./supabase";

/** Support tickets need a connection: they go straight to the server. */
export type Ticket = {
  id: string;
  ticket_code: string;
  subject: string;
  body: string;
  category: string;
  status: "open" | "in_progress" | "resolved";
  created_at: string;
  updated_at: string;
  raised_by: string;
  message_count: number;
};
export type TicketMessage = { id: string; body: string; author_id: string; created_at: string };

export const TICKET_CATEGORIES = ["general", "account", "soil", "crop_protection", "marketplace", "finance", "app", "other"] as const;

export async function myTickets(userId: string): Promise<Ticket[]> {
  const { data, error } = await supabase
    .from("support_tickets_list")
    .select("id, ticket_code, subject, body, category, status, created_at, updated_at, raised_by, message_count")
    .eq("raised_by", userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as Ticket[];
}

export async function getTicket(id: string): Promise<{ ticket: Ticket; messages: TicketMessage[] }> {
  const [t, m] = await Promise.all([
    supabase.from("support_tickets_list").select("id, ticket_code, subject, body, category, status, created_at, updated_at, raised_by, message_count").eq("id", id).single(),
    supabase.from("ticket_messages").select("id, body, author_id, created_at").eq("ticket_id", id).order("created_at"),
  ]);
  if (t.error) throw new Error(t.error.message);
  if (m.error) throw new Error(m.error.message);
  return { ticket: t.data as Ticket, messages: (m.data ?? []) as TicketMessage[] };
}

export async function raiseTicket(input: { subject: string; body: string; category: string }): Promise<string> {
  const { data, error } = await supabase.from("support_tickets").insert({ ...input, priority: "normal" }).select("id").single();
  if (error) throw new Error(error.message);
  return (data as { id: string }).id;
}

export async function replyTicket(ticketId: string, body: string): Promise<void> {
  const { error } = await supabase.from("ticket_messages").insert({ ticket_id: ticketId, body });
  if (error) throw new Error(error.message);
}
