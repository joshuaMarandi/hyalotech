"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, CalendarClock, MessageSquareText, Plus, Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useOfficerOptions, useRegions, useSurveyOptions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { assignmentsDataset, type AssignmentListRow } from "@/lib/datasets";
import { AssignmentEditDialog, AssignmentFormDialog } from "./assignment-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, AssignmentListRow>();

export const assignmentStatusTone: Record<string, StatusTone> = {
  pending: "neutral",
  in_progress: "info",
  completed: "success",
  cancelled: "danger",
};

type Status = "pending" | "in_progress" | "completed" | "cancelled";

export function AssignmentsPage() {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const canCreate = useCan("survey_assignments", "create");
  const canEdit = useCan("survey_assignments", "edit");
  const canDelete = useCan("survey_assignments", "delete");
  const canSeeOfficers = useCan("field_officers", "view");
  const canSeeResponses = useCan("survey_responses", "view");
  const { state, update, setFilter, reset } = useListState(assignmentsDataset as never);
  const query = useList(assignmentsDataset, state);
  const surveys = useSurveyOptions();
  const officers = useOfficerOptions(canSeeOfficers);
  const regions = useRegions();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<AssignmentListRow | null>(null);
  const [pending, setPending] = useState<{ row: AssignmentListRow; kind: "cancel" | "delete" } | null>(null);
  const [busy, setBusy] = useState(false);

  const runPending = async () => {
    if (!pending?.row.id) return;
    setBusy(true);
    const db = createClient().from("survey_assignments");
    const { error } =
      pending.kind === "delete" ? await db.delete().eq("id", pending.row.id) : await db.update({ status: "cancelled" }).eq("id", pending.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(pending.kind === "delete" ? t("assignments.deleted") : t("assignments.cancelled"));
    setPending(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const surveyTitle = (r: AssignmentListRow) => (locale === "sw" && r.survey_title_sw ? r.survey_title_sw : r.survey_title);

  const columns: DataTableColumn<AssignmentListRow>[] = [
    col.accessor("survey_title", {
      header: t("assignments.fields.assignment"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="min-w-48">
            <div className="font-medium">{r.kind === "visit" ? t("assignments.visitTo", { name: r.farmer_name ?? "" }) : surveyTitle(r)}</div>
            <div className="text-xs text-muted-foreground">
              {r.kind === "visit" ? [r.farmer_code, surveyTitle(r)].filter(Boolean).join(" - ") : t("assignments.kind.survey")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("officer_name", { header: t("assignments.fields.officer") }),
    col.accessor("region_name", { header: t("geo.region"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("due_on", {
      header: t("assignments.fields.dueOn"),
      cell: (c) => {
        if (!c.getValue()) return <span className="text-muted-foreground">-</span>;
        return (
          <div className="flex flex-col gap-1">
            <span className="tabular-nums">{format.dateTime(new Date(`${c.getValue()}T00:00:00`), { dateStyle: "medium" })}</span>
            {c.row.original.overdue ? <StatusBadge tone="danger">{t("assignments.overdue")}</StatusBadge> : null}
          </div>
        );
      },
    }),
    col.accessor("response_count", {
      header: t("assignments.fields.progress"),
      cell: (c) => {
        const r = c.row.original;
        const text = r.target_count ? `${r.response_count ?? 0} / ${r.target_count}` : String(r.response_count ?? 0);
        return canSeeResponses && (r.response_count ?? 0) > 0 ? (
          <Link
            className="tabular-nums text-accent underline-offset-4 hover:underline"
            href={{ pathname: "/surveys/responses", query: { assignment: r.id ?? "" } }}
            onClick={(e) => e.stopPropagation()}
          >
            {text}
          </Link>
        ) : (
          <span className="tabular-nums">{text}</span>
        );
      },
    }),
    col.accessor("status", {
      header: t("assignments.fields.status"),
      cell: (c) => {
        const s = (c.getValue() ?? "pending") as Status;
        return <StatusBadge tone={assignmentStatusTone[s]}>{t(`assignments.status.${s}`)}</StatusBadge>;
      },
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        const open = row.status === "pending" || row.status === "in_progress";
        return (
          <RowActions onEdit={canEdit ? () => setEditing(row) : undefined}>
            {canSeeResponses && (row.response_count ?? 0) > 0 ? (
              <DropdownMenuItem asChild>
                <Link href={{ pathname: "/surveys/responses", query: { assignment: row.id ?? "" } }}>
                  <MessageSquareText aria-hidden />
                  {t("surveys.viewResponses")}
                </Link>
              </DropdownMenuItem>
            ) : null}
            {(canEdit && open) || (canDelete && row.status === "pending") ? <DropdownMenuSeparator /> : null}
            {canEdit && open ? (
              <DropdownMenuItem variant="destructive" onSelect={() => setPending({ row, kind: "cancel" })}>
                <Ban aria-hidden />
                {t("assignments.cancel")}
              </DropdownMenuItem>
            ) : null}
            {canDelete && row.status === "pending" && (row.response_count ?? 0) === 0 ? (
              <DropdownMenuItem variant="destructive" onSelect={() => setPending({ row, kind: "delete" })}>
                <Trash2 aria-hidden />
                {t("common.delete")}
              </DropdownMenuItem>
            ) : null}
          </RowActions>
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);
  const overdueOnly = state.filters.overdue === "yes";

  return (
    <>
      <PageHeader
        title={t("nav.surveyAssignments")}
        description={t("assignments.description")}
        actions={
          <>
            {canCreate ? (
              <Button onClick={() => setAddOpen(true)}>
                <Plus aria-hidden />
                {t("assignments.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="survey-assignments"
        toolbar={<ExportMenu dataset="survey-assignments" module="survey_assignments" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["survey_title", "officer_name", "region_name", "due_on", "status"]}
        searchPlaceholder={t("assignments.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={canEdit ? (r) => setEditing(r) : undefined}
        filters={
          <>
            <FilterSelect label={t("assignments.fields.survey")} value={state.filters.survey} onChange={(v) => setFilter("survey", v)} options={surveys.data ?? []} className="w-48" />
            {canSeeOfficers ? (
              <FilterSelect label={t("assignments.fields.officer")} value={state.filters.officer} onChange={(v) => setFilter("officer", v)} options={officers.data ?? []} className="w-44" />
            ) : null}
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            <FilterSelect
              label={t("assignments.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={(["pending", "in_progress", "completed", "cancelled"] as const).map((s) => ({ value: s, label: t(`assignments.status.${s}`) }))}
            />
            <FilterSelect
              label={t("assignments.fields.kind")}
              value={state.filters.kind}
              onChange={(v) => setFilter("kind", v)}
              options={(["survey", "visit"] as const).map((k) => ({ value: k, label: t(`assignments.kind.${k}`) }))}
              className="w-36"
            />
            <Button variant={overdueOnly ? "secondary" : "ghost"} size="sm" onClick={() => setFilter("overdue", overdueOnly ? undefined : "yes")}>
              <CalendarClock aria-hidden />
              {t("assignments.overdueOnly")}
            </Button>
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: CalendarClock,
          title: filtered ? t("table.noMatches") : t("assignments.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("assignments.emptyDescription"),
          action:
            !filtered && canCreate ? (
              <Button onClick={() => setAddOpen(true)}>
                <Plus aria-hidden />
                {t("assignments.add")}
              </Button>
            ) : undefined,
        }}
      />
      <AssignmentFormDialog open={addOpen} onOpenChange={setAddOpen} />
      <AssignmentEditDialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} assignment={editing} />
      <ConfirmDialog
        open={Boolean(pending)}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.kind === "delete" ? t("assignments.deleteTitle") : t("assignments.cancelTitle")}
        description={pending?.kind === "delete" ? t("assignments.deleteDescription") : t("assignments.cancelDescription")}
        confirmLabel={pending?.kind === "delete" ? t("common.delete") : t("assignments.cancel")}
        pending={busy}
        onConfirm={() => void runPending()}
      />
    </>
  );
}
