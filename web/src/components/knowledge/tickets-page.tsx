"use client";

import { useState, useTransition } from "react";
import { LifeBuoy, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan, useSession } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { ticketsDataset, type TicketRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, ticketSchema } from "@/lib/validation";

const col = createColumnHelper<typeof dataTableFeatures, TicketRow>();
const NONE = "__none";

export const ticketTone: Record<string, StatusTone> = { open: "warning", in_progress: "info", resolved: "success" };
const priorityTone: Record<string, StatusTone> = { low: "neutral", normal: "neutral", high: "danger" };

function useAgents(enabled: boolean) {
  return useQuery({
    queryKey: ["support-agents"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("support_agents");
      if (error) throw error;
      return (data ?? []).flatMap((a) => (a.id ? [{ value: a.id, label: a.full_name ?? "" }] : []));
    },
  });
}

/** Questions and problems raised by any user, answered by support staff (FR-KNW-03). */
export function TicketsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const regionList = useRegions();
  const regions = (regionList.data ?? []).map((r) => ({ value: String(r.id), label: r.name }));
  const staff = useCan("support_tickets", "edit");
  const agents = useAgents(staff);
  const [open, setOpen] = useState<TicketRow | null>(null);
  const opt = (list: readonly string[], key: string) => list.map((v) => ({ value: v, label: t(`${key}.${v}`) }));

  const columns: DataTableColumn<TicketRow>[] = [
    col.accessor("ticket_code", {
      header: t("tickets.fields.subject"),
      cell: (c) => (
        <div className="min-w-56">
          <div className="font-medium">{c.row.original.subject}</div>
          <div className="text-xs text-muted-foreground tabular-nums">
            {c.getValue()} · {t(`tickets.categories.${c.row.original.category}`)}
          </div>
        </div>
      ),
    }),
    col.accessor("raised_by_name", {
      header: t("tickets.fields.raisedBy"),
      cell: (c) => (
        <div>
          <div className="text-sm">{c.getValue()}</div>
          {c.row.original.farmer_code ? <div className="text-xs text-muted-foreground">{c.row.original.farmer_code}</div> : null}
        </div>
      ),
    }),
    col.accessor("priority", {
      header: t("tickets.fields.priority"),
      cell: (c) => <StatusBadge tone={priorityTone[c.getValue() ?? ""] ?? "neutral"}>{t(`tickets.priorities.${c.getValue()}`)}</StatusBadge>,
    }),
    col.accessor("status", {
      header: t("tickets.fields.status"),
      cell: (c) => <StatusBadge tone={ticketTone[c.getValue() ?? ""] ?? "neutral"}>{t(`tickets.statuses.${c.getValue()}`)}</StatusBadge>,
    }),
    col.accessor("assigned_to_name", { header: t("tickets.fields.assignedTo"), cell: (c) => <span className="text-sm">{c.getValue() ?? t("tickets.unassigned")}</span> }),
    col.accessor("updated_at", {
      header: t("tickets.fields.updatedAt"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.relativeTime(new Date(c.getValue()!), new Date()) : ""}</span>,
    }),
  ];

  const fields: FieldSpec[] = [
    { name: "subject", label: t("tickets.fields.subject"), type: "text", required: true, span: "full" },
    { name: "category", label: t("tickets.fields.category"), type: "select", options: opt(TICKET_CATEGORIES, "tickets.categories"), required: true, span: "half" },
    { name: "priority", label: t("tickets.fields.priority"), type: "select", options: opt(TICKET_PRIORITIES, "tickets.priorities"), required: true, span: "half" },
    { name: "body", label: t("tickets.fields.body"), type: "textarea", rows: 6, required: true, hint: t("tickets.bodyHint") },
  ];

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.supportTickets")}
        prefix="tickets"
        icon={LifeBuoy}
        module="support_tickets"
        table="support_tickets"
        dataset={ticketsDataset}
        datasetKey="support-tickets"
        columns={columns}
        sortable={["updated_at", "priority", "status"]}
        onRowClick={setOpen}
        initial={{ filters: { status: "unresolved" } }}
        filters={[
          { key: "status", label: t("tickets.fields.status"), options: [{ value: "unresolved", label: t("tickets.unresolved") }, ...opt(TICKET_STATUSES, "tickets.statuses")] },
          { key: "category", label: t("tickets.fields.category"), options: opt(TICKET_CATEGORIES, "tickets.categories") },
          { key: "priority", label: t("tickets.fields.priority"), options: opt(TICKET_PRIORITIES, "tickets.priorities") },
          ...(staff
            ? [
                { key: "assigned", label: t("tickets.fields.assignedTo"), options: [{ value: "none", label: t("tickets.unassigned") }, ...(agents.data ?? [])] },
                { key: "region", label: t("tickets.fields.region"), options: regions },
              ]
            : []),
        ]}
        form={{
          fields,
          schema: ticketSchema,
          toValues: (r) => ({ subject: r?.subject ?? "", body: r?.body ?? "", category: r?.category ?? "general", priority: r?.priority ?? "normal" }),
          toRow: (v) => ({ subject: String(v.subject).trim(), body: String(v.body).trim(), category: v.category, priority: v.priority }),
        }}
      />
      <TicketDialog ticket={open} agents={agents.data ?? []} onClose={() => setOpen(null)} />
    </>
  );
}

function TicketDialog({ ticket, agents, onClose }: { ticket: TicketRow | null; agents: { value: string; label: string }[]; onClose: () => void }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const staff = useCan("support_tickets", "edit");
  const [pending, startTransition] = useTransition();
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("open");
  const [priority, setPriority] = useState("normal");
  const [assignee, setAssignee] = useState(NONE);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  if (ticket && loadedFor !== ticket.id) {
    setLoadedFor(ticket.id);
    setReply("");
    setStatus(ticket.status ?? "open");
    setPriority(ticket.priority ?? "normal");
    setAssignee(ticket.assigned_to ?? NONE);
  } else if (!ticket && loadedFor) {
    setLoadedFor(null);
  }

  const messages = useQuery({
    queryKey: ["ticket-messages", ticket?.id],
    enabled: Boolean(ticket?.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("ticket_messages")
        .select("id, body, author_id, created_at")
        .eq("ticket_id", ticket!.id!)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["list"] });
    await queryClient.invalidateQueries({ queryKey: ["ticket-messages", ticket?.id] });
  };

  const resolved = ticket?.status === "resolved";
  const canReply = staff || (ticket?.raised_by === userId && !resolved);
  const changed = ticket && (status !== ticket.status || priority !== ticket.priority || assignee !== (ticket.assigned_to ?? NONE));

  const send = () =>
    startTransition(async () => {
      const body = reply.trim();
      if (!body) return;
      const { error } = await createClient().from("ticket_messages").insert({ ticket_id: ticket!.id!, body });
      if (error) return void toast.error(error.message);
      setReply("");
      toast.success(t("tickets.replySent"));
      await refresh();
    });

  const saveStaff = () =>
    startTransition(async () => {
      const { error } = await createClient()
        .from("support_tickets")
        .update({ status, priority, assigned_to: assignee === NONE ? null : assignee })
        .eq("id", ticket!.id!);
      if (error) return void toast.error(error.message);
      toast.success(t("tickets.updated"));
      await refresh();
      onClose();
    });

  const who = (authorId: string) =>
    authorId === userId ? t("tickets.you") : authorId === ticket?.raised_by ? (ticket?.raised_by_name ?? "") : t("tickets.supportTeam");

  return (
    <Dialog open={ticket !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{ticket?.subject}</DialogTitle>
          <DialogDescription>
            {ticket ? `${ticket.ticket_code} · ${t(`tickets.categories.${ticket.category}`)} · ${ticket.raised_by_name ?? ""}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone={ticketTone[ticket?.status ?? ""] ?? "neutral"}>{ticket ? t(`tickets.statuses.${ticket.status}`) : ""}</StatusBadge>
          <StatusBadge tone={priorityTone[ticket?.priority ?? ""] ?? "neutral"}>{ticket ? t(`tickets.priorities.${ticket.priority}`) : ""}</StatusBadge>
        </div>

        <ol className="flex flex-col gap-3" aria-label={t("tickets.thread")}>
          <li className="rounded-md border bg-muted/40 p-3">
            <div className="mb-1 flex justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{ticket?.raised_by_name}</span>
              <span className="tabular-nums">{ticket?.created_at ? format.dateTime(new Date(ticket.created_at), { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
            </div>
            <p className="whitespace-pre-line text-sm">{ticket?.body}</p>
          </li>
          {(messages.data ?? []).map((m) => (
            <li key={m.id} className={m.author_id === ticket?.raised_by ? "rounded-md border bg-muted/40 p-3" : "rounded-md border p-3 sm:ml-8"}>
              <div className="mb-1 flex justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{who(m.author_id)}</span>
                <span className="tabular-nums">{format.dateTime(new Date(m.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
              </div>
              <p className="whitespace-pre-line text-sm">{m.body}</p>
            </li>
          ))}
          {messages.isSuccess && messages.data.length === 0 ? <li className="text-sm text-muted-foreground">{t("tickets.noReplies")}</li> : null}
        </ol>

        {canReply ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="ticket-reply">{t("tickets.reply")}</Label>
            <Textarea id="ticket-reply" rows={3} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="flex justify-end">
              <Button onClick={send} disabled={pending || !reply.trim()}>
                <Send aria-hidden />
                {t("tickets.send")}
              </Button>
            </div>
          </div>
        ) : resolved ? (
          <p className="text-sm text-muted-foreground">{t("tickets.resolvedNote")}</p>
        ) : null}

        {staff ? (
          <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label>{t("tickets.fields.status")}</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`tickets.statuses.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("tickets.fields.priority")}</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_PRIORITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`tickets.priorities.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("tickets.fields.assignedTo")}</Label>
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("tickets.unassigned")}</SelectItem>
                  {agents.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
          {staff ? (
            <Button onClick={saveStaff} disabled={pending || !changed}>
              {t("common.save")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
