"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, ListChecks, Lock, LockOpen, MessageSquareText, Pencil, Plus, Send } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import { surveysDataset, type SurveyListRow } from "@/lib/datasets";
import { AssignmentFormDialog } from "./assignment-form-dialog";
import { SurveyFormDialog, type SurveyMeta } from "./survey-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, SurveyListRow>();

export const surveyStatusTone: Record<string, StatusTone> = { draft: "neutral", published: "success", closed: "warning" };

type PendingAction = { row: SurveyListRow; kind: "archive" | "restore" | "close" | "reopen" };

export function SurveysPage() {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canCreate = useCan("surveys", "create");
  const canEdit = useCan("surveys", "edit");
  const canDelete = useCan("surveys", "delete");
  const canAssign = useCan("survey_assignments", "create");
  const canSeeResponses = useCan("survey_responses", "view");
  const { state, update, setFilter, reset } = useListState(surveysDataset as never);
  const query = useList(surveysDataset, state);
  const [form, setForm] = useState<{ open: boolean; survey: SurveyMeta | null }>({ open: false, survey: null });
  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const archived = state.filters.archived === "1";

  const title = (r: SurveyListRow) => (locale === "sw" && r.title_sw ? r.title_sw : (r.title ?? ""));

  const runAction = async () => {
    if (!action?.row.id) return;
    setBusy(true);
    const patch =
      action.kind === "archive"
        ? { deleted_at: new Date().toISOString() }
        : action.kind === "restore"
          ? { deleted_at: null }
          : { status: action.kind === "close" ? "closed" : "published" };
    const { error } = await createClient().from("surveys").update(patch).eq("id", action.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(t(`surveys.done.${action.kind}`));
    setAction(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
    void queryClient.invalidateQueries({ queryKey: ["ref", "surveys"] });
  };

  const columns: DataTableColumn<SurveyListRow>[] = [
    col.accessor("title", {
      header: t("surveys.fields.title"),
      cell: (c) => (
        <div className="min-w-48">
          <div className="font-medium">{title(c.row.original)}</div>
          {c.row.original.description ? <div className="line-clamp-1 text-xs text-muted-foreground">{c.row.original.description}</div> : null}
        </div>
      ),
    }),
    col.accessor("status", {
      header: t("surveys.fields.status"),
      cell: (c) => {
        const row = c.row.original;
        if (row.deleted_at) return <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>;
        const status = (row.status ?? "draft") as "draft" | "published" | "closed";
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={surveyStatusTone[status]}>{t(`surveys.status.${status}`)}</StatusBadge>
            {row.has_draft && status !== "draft" ? <StatusBadge tone="info">{t("surveys.unpublishedChanges")}</StatusBadge> : null}
          </div>
        );
      },
    }),
    col.accessor("current_version", {
      header: t("surveys.fields.version"),
      cell: (c) => (c.getValue() ? <span className="tabular-nums">v{c.getValue()}</span> : <span className="text-muted-foreground">-</span>),
    }),
    col.accessor("question_count", { header: t("surveys.fields.questions"), cell: (c) => <span className="tabular-nums">{c.getValue() ?? 0}</span> }),
    col.accessor("response_count", {
      header: t("surveys.fields.responses"),
      cell: (c) =>
        canSeeResponses && (c.getValue() ?? 0) > 0 ? (
          <Link
            className="tabular-nums text-accent underline-offset-4 hover:underline"
            href={{ pathname: "/surveys/responses", query: { survey: c.row.original.id ?? "" } }}
            onClick={(e) => e.stopPropagation()}
          >
            {c.getValue()}
          </Link>
        ) : (
          <span className="tabular-nums">{c.getValue() ?? 0}</span>
        ),
    }),
    col.accessor("open_assignments", { header: t("surveys.fields.openAssignments"), cell: (c) => <span className="tabular-nums">{c.getValue() ?? 0}</span> }),
    col.accessor("updated_at", {
      header: t("common.updatedAt"),
      cell: (c) => (c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : null),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        const live = !row.deleted_at;
        return (
          <RowActions
            onArchive={canDelete && live ? () => setAction({ row, kind: "archive" }) : undefined}
            onRestore={canDelete && !live ? () => setAction({ row, kind: "restore" }) : undefined}
          >
            {live ? (
              <DropdownMenuItem onSelect={() => router.push(`/surveys/${row.id}`)}>
                <ListChecks aria-hidden />
                {canEdit ? t("surveys.openBuilder") : t("surveys.viewQuestions")}
              </DropdownMenuItem>
            ) : null}
            {canEdit && live ? (
              <DropdownMenuItem
                onSelect={() => setForm({ open: true, survey: { id: row.id!, title: row.title ?? "", title_sw: row.title_sw, description: row.description } })}
              >
                <Pencil aria-hidden />
                {t("surveys.editDetails")}
              </DropdownMenuItem>
            ) : null}
            {canAssign && live && row.status === "published" ? (
              <DropdownMenuItem onSelect={() => setAssignFor(row.id)}>
                <Send aria-hidden />
                {t("surveys.assign")}
              </DropdownMenuItem>
            ) : null}
            {canSeeResponses && (row.response_count ?? 0) > 0 ? (
              <DropdownMenuItem asChild>
                <Link href={{ pathname: "/surveys/responses", query: { survey: row.id ?? "" } }}>
                  <MessageSquareText aria-hidden />
                  {t("surveys.viewResponses")}
                </Link>
              </DropdownMenuItem>
            ) : null}
            {canEdit && live && row.status === "published" ? (
              <DropdownMenuItem onSelect={() => setAction({ row, kind: "close" })}>
                <Lock aria-hidden />
                {t("surveys.close")}
              </DropdownMenuItem>
            ) : null}
            {canEdit && live && row.status === "closed" ? (
              <DropdownMenuItem onSelect={() => setAction({ row, kind: "reopen" })}>
                <LockOpen aria-hidden />
                {t("surveys.reopen")}
              </DropdownMenuItem>
            ) : null}
          </RowActions>
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);
  const actionTitle = action ? t(`surveys.confirm.${action.kind}Title`, { title: title(action.row) }) : "";

  return (
    <>
      <PageHeader
        title={t("nav.surveys")}
        description={query.data ? t("surveys.count", { count: query.data.total }) : t("surveys.description")}
        actions={
          <>
            <ExportMenu dataset="surveys" module="surveys" state={state} />
            {canCreate ? (
              <Button onClick={() => setForm({ open: true, survey: null })}>
                <Plus aria-hidden />
                {t("surveys.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DataTable
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["title", "status", "response_count", "updated_at"]}
        searchPlaceholder={t("surveys.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && !r.deleted_at && router.push(`/surveys/${r.id}`)}
        filters={
          <>
            <FilterSelect
              label={t("surveys.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={(["draft", "published", "closed"] as const).map((s) => ({ value: s, label: t(`surveys.status.${s}`) }))}
              className="w-40"
            />
            {canDelete ? (
              <Button variant={archived ? "secondary" : "ghost"} size="sm" onClick={() => setFilter("archived", archived ? undefined : "1")}>
                {archived ? t("common.showActive") : t("common.showArchived")}
              </Button>
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: ClipboardList,
          title: filtered ? t("table.noMatches") : t("surveys.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("surveys.emptyDescription"),
          action:
            !filtered && canCreate ? (
              <Button onClick={() => setForm({ open: true, survey: null })}>
                <Plus aria-hidden />
                {t("surveys.add")}
              </Button>
            ) : undefined,
        }}
      />
      <SurveyFormDialog open={form.open} survey={form.survey} onOpenChange={(open) => setForm((f) => ({ ...f, open }))} />
      <AssignmentFormDialog open={Boolean(assignFor)} onOpenChange={(o) => !o && setAssignFor(null)} surveyId={assignFor} />
      <ConfirmDialog
        open={Boolean(action)}
        onOpenChange={(o) => !o && setAction(null)}
        title={actionTitle}
        description={action ? t(`surveys.confirm.${action.kind}Description`) : undefined}
        confirmLabel={action ? t(`surveys.confirm.${action.kind}`) : ""}
        destructive={action?.kind === "archive" || action?.kind === "close"}
        pending={busy}
        onConfirm={() => void runAction()}
      />
    </>
  );
}
