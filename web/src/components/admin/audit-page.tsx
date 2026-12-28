"use client";

import { useState } from "react";
import { ScrollText } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { actionTone, changedFields, formatValue } from "@/components/audit/record-history";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { auditDataset, type AuditListRow } from "@/lib/datasets";
import type { Json } from "@/lib/database.types";

/** Tables with the audit trigger (supabase/migrations). */
export const AUDITED_TABLES = [
  "farmers",
  "farm_plots",
  "farm_photos",
  "officer_assignments",
  "field_officers",
  "profiles",
  "roles",
  "role_permissions",
  "crops",
  "regions",
  "districts",
  "wards",
  "villages",
  "app_settings",
] as const;
type AuditedTable = (typeof AUDITED_TABLES)[number];

const AUDIT_ACTIONS = ["INSERT", "UPDATE", "DELETE", "APPROVE", "REJECT"] as const;

const col = createColumnHelper<typeof dataTableFeatures, AuditListRow>();

function rowEntries(data: Json | null): { field: string; value: string }[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data).map(([field, v]) => ({ field, value: formatValue(v) }));
}

export function AuditPage() {
  const t = useTranslations();
  const format = useFormatter();
  const { state, update, setFilter, reset } = useListState(auditDataset as never);
  const query = useList(auditDataset, state);
  const [open, setOpen] = useState<AuditListRow | null>(null);
  const tableLabel = (name: string | null) =>
    name && (AUDITED_TABLES as readonly string[]).includes(name) ? t(`audit.tables.${name as AuditedTable}`) : (name ?? "-");
  const actionLabel = (a: string | null) => ((AUDIT_ACTIONS as readonly string[]).includes(a ?? "") ? t(`audit.actions.${a as (typeof AUDIT_ACTIONS)[number]}`) : (a ?? "-"));

  const columns: DataTableColumn<AuditListRow>[] = [
    col.accessor("created_at", {
      header: t("audit.fields.when"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap">{format.dateTime(new Date(c.getValue()!), { dateStyle: "medium", timeStyle: "short" })}</span> : "-"),
    }),
    col.accessor("actor_name", { header: t("audit.fields.actor"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">{t("audit.system")}</span> }),
    col.accessor("action", { header: t("audit.fields.action"), cell: (c) => <StatusBadge tone={actionTone[c.getValue() ?? ""] ?? "neutral"}>{actionLabel(c.getValue())}</StatusBadge> }),
    col.accessor("table_name", { header: t("audit.fields.table"), cell: (c) => tableLabel(c.getValue()) }),
    col.accessor("record_id", { header: t("audit.fields.record"), cell: (c) => <span className="font-mono text-xs break-all">{c.getValue()}</span> }),
    col.display({
      id: "summary",
      header: t("audit.fields.changes"),
      cell: (c) => {
        const r = c.row.original;
        if (r.action !== "UPDATE") return <span className="text-muted-foreground">-</span>;
        const fields = changedFields(r.old_data, r.new_data).map((f) => f.field);
        return <span className="line-clamp-1 max-w-56 font-mono text-xs">{fields.join(", ") || "-"}</span>;
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);
  const changes = open && open.action === "UPDATE" ? changedFields(open.old_data, open.new_data) : [];
  const snapshot = open ? rowEntries(open.action === "DELETE" ? open.old_data : open.new_data) : [];

  return (
    <>
      <PageHeader title={t("nav.auditLog")} description={t("audit.description")} />
      <DateRangeFilter />
      <DataTable
        tableId="audit-log"
        toolbar={<ExportMenu dataset="audit-log" module="audit_log" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["created_at", "actor_name", "action", "table_name"]}
        searchPlaceholder={t("audit.searchPlaceholder")}
        getRowId={(r) => String(r.id ?? "")}
        onRowClick={setOpen}
        filters={
          <>
            <FilterSelect
              label={t("audit.fields.table")}
              value={state.filters.table}
              onChange={(v) => setFilter("table", v)}
              options={AUDITED_TABLES.map((name) => ({ value: name, label: t(`audit.tables.${name}`) }))}
              className="w-44"
            />
            <FilterSelect
              label={t("audit.fields.action")}
              value={state.filters.action}
              onChange={(v) => setFilter("action", v)}
              options={AUDIT_ACTIONS.map((a) => ({ value: a, label: t(`audit.actions.${a}`) }))}
              className="w-36"
            />
            <div className="flex items-center gap-1.5">
              <Label htmlFor="audit_from" className="text-xs text-muted-foreground">
                {t("audit.from")}
              </Label>
              <Input id="audit_from" type="date" className="h-8 w-36" value={state.filters.from ?? ""} max={state.filters.to} onChange={(e) => setFilter("from", e.target.value || undefined)} />
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="audit_to" className="text-xs text-muted-foreground">
                {t("audit.to")}
              </Label>
              <Input id="audit_to" type="date" className="h-8 w-36" value={state.filters.to ?? ""} min={state.filters.from} onChange={(e) => setFilter("to", e.target.value || undefined)} />
            </div>
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: ScrollText, title: filtered ? t("table.noMatches") : t("audit.empty"), description: filtered ? t("table.noMatchesHint") : undefined }}
      />
      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
          <SheetHeader className="border-b p-6">
            <div className="flex items-center gap-2">
              <StatusBadge tone={actionTone[open?.action ?? ""] ?? "neutral"}>{actionLabel(open?.action ?? null)}</StatusBadge>
              <SheetTitle>{tableLabel(open?.table_name ?? null)}</SheetTitle>
            </div>
            <SheetDescription>
              {open?.actor_name ?? t("audit.system")}
              {open?.created_at ? ` - ${format.dateTime(new Date(open.created_at), { dateStyle: "full", timeStyle: "medium" })}` : ""}
            </SheetDescription>
            <p className="font-mono text-xs break-all text-muted-foreground">{open?.record_id}</p>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-6">
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-figure">{t("audit.field")}</TableHead>
                      {open?.action === "UPDATE" ? (
                        <>
                          <TableHead className="text-figure">{t("audit.before")}</TableHead>
                          <TableHead className="text-figure">{t("audit.after")}</TableHead>
                        </>
                      ) : (
                        <TableHead className="text-figure">{t("audit.value")}</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {open?.action === "UPDATE"
                      ? changes.map((c) => (
                          <TableRow key={c.field}>
                            <TableCell className="align-top font-mono text-xs">{c.field}</TableCell>
                            <TableCell className="whitespace-normal break-all text-muted-foreground">{c.from}</TableCell>
                            <TableCell className="whitespace-normal break-all">{c.to}</TableCell>
                          </TableRow>
                        ))
                      : snapshot.map((c) => (
                          <TableRow key={c.field}>
                            <TableCell className="align-top font-mono text-xs">{c.field}</TableCell>
                            <TableCell className="whitespace-normal break-all">{c.value}</TableCell>
                          </TableRow>
                        ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </>
  );
}
