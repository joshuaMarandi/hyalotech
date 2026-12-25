"use client";

import { useState } from "react";
import { MessageSquareText } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useRegions, useSurveyOptions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { responsesDataset, type ResponseListRow } from "@/lib/datasets";
import { ResponseSheet, responseStatusTone } from "./response-sheet";
import { ResponsesSummary } from "./responses-summary";

const col = createColumnHelper<typeof dataTableFeatures, ResponseListRow>();

type Status = "pending" | "valid" | "needs_correction";

export function ResponsesPage({ initialFilters }: { initialFilters: Record<string, string | undefined> }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const canDelete = useCan("survey_responses", "delete");
  const { state, update, setFilter, reset } = useListState(responsesDataset as never, { filters: initialFilters });
  const query = useList(responsesDataset, state);
  const surveys = useSurveyOptions();
  const regions = useRegions();
  const [open, setOpen] = useState<string | null>(null);
  const [archive, setArchive] = useState<{ row: ResponseListRow; restore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("table");
  const archived = state.filters.archived === "1";

  const doArchive = async () => {
    if (!archive?.row.id) return;
    setBusy(true);
    const { error } = await createClient()
      .from("survey_responses")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("responses.restored") : t("responses.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<ResponseListRow>[] = [
    col.accessor("submitted_at", {
      header: t("responses.fields.submittedAt"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(c.getValue()!), { dateStyle: "medium", timeStyle: "short" })}</span> : null),
    }),
    col.accessor("survey_title", {
      header: t("responses.fields.survey"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{locale === "sw" && c.row.original.survey_title_sw ? c.row.original.survey_title_sw : c.getValue()}</div>
          <div className="text-xs text-muted-foreground">v{c.row.original.version}</div>
        </div>
      ),
    }),
    col.accessor("farmer_name", {
      header: t("responses.fields.farmer"),
      cell: (c) =>
        c.getValue() ? (
          <div className="min-w-36">
            <div>{c.getValue()}</div>
            <div className="font-mono text-xs text-muted-foreground">{c.row.original.farmer_code}</div>
          </div>
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    }),
    col.accessor("region_name", { header: t("geo.region"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("submitted_by_name", { header: t("responses.fields.submittedBy") }),
    col.accessor("validation_status", {
      header: t("responses.fields.status"),
      cell: (c) => {
        if (c.row.original.deleted_at) return <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>;
        const s = (c.getValue() ?? "pending") as Status;
        return <StatusBadge tone={responseStatusTone[s]}>{t(`responses.status.${s}`)}</StatusBadge>;
      },
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        return (
          <RowActions
            onView={() => row.id && setOpen(row.id)}
            onArchive={canDelete && !row.deleted_at ? () => setArchive({ row, restore: false }) : undefined}
            onRestore={canDelete && row.deleted_at ? () => setArchive({ row, restore: true }) : undefined}
          />
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  const filters = (
    <>
      <FilterSelect
        label={t("responses.fields.survey")}
        value={state.filters.survey}
        onChange={(v) => update({ filters: { ...state.filters, survey: v, version: undefined } })}
        options={surveys.data ?? []}
        className="w-48"
      />
      <FilterSelect
        label={t("responses.fields.status")}
        value={state.filters.status}
        onChange={(v) => setFilter("status", v)}
        options={(["pending", "valid", "needs_correction"] as const).map((s) => ({ value: s, label: t(`responses.status.${s}`) }))}
        className="w-44"
      />
      <FilterSelect
        label={t("geo.region")}
        value={state.filters.region}
        onChange={(v) => setFilter("region", v)}
        options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
      />
      <Input
        type="date"
        className="h-8 w-38"
        aria-label={t("responses.from")}
        title={t("responses.from")}
        value={state.filters.from ?? ""}
        onChange={(e) => setFilter("from", e.target.value || undefined)}
      />
      <Input
        type="date"
        className="h-8 w-38"
        aria-label={t("responses.to")}
        title={t("responses.to")}
        value={state.filters.to ?? ""}
        onChange={(e) => setFilter("to", e.target.value || undefined)}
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
  );

  return (
    <>
      <PageHeader
        title={t("nav.surveyResponses")}
        description={t("responses.description")}
      />
      {state.filters.assignment || state.filters.farmer ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {state.filters.assignment ? t("responses.filteredByAssignment") : t("responses.filteredByFarmer")}
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => update({ filters: { ...state.filters, assignment: undefined, farmer: undefined } })}>
            {t("responses.clearFilter")}
          </Button>
        </div>
      ) : null}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="table">{t("responses.tabTable")}</TabsTrigger>
          <TabsTrigger value="summary">{t("responses.tabSummary")}</TabsTrigger>
        </TabsList>
        <TabsContent value="table" className="mt-4">
          <DateRangeFilter />
          <DataTable
        tableId="survey-responses"
        toolbar={<ExportMenu dataset="survey-responses" module="survey_responses" state={state} />}
            columns={columns}
            query={query}
            state={state}
            onStateChange={update}
            sortable={["submitted_at", "survey_title", "farmer_name", "region_name", "submitted_by_name", "validation_status"]}
            searchPlaceholder={t("responses.searchPlaceholder")}
            getRowId={(r) => r.id ?? ""}
            onRowClick={(r) => r.id && setOpen(r.id)}
            filters={filters}
            empty={{
              icon: MessageSquareText,
              title: filtered ? t("table.noMatches") : t("responses.emptyTitle"),
              description: filtered ? t("table.noMatchesHint") : t("responses.emptyDescription"),
            }}
          />
        </TabsContent>
        <TabsContent value="summary" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">{filters}</div>
          <ResponsesSummary state={state} />
        </TabsContent>
      </Tabs>
      <ResponseSheet responseId={open} onOpenChange={(o) => !o && setOpen(null)} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("responses.restoreTitle") : t("responses.archiveTitle")}
        description={archive?.restore ? t("responses.restoreDescription") : t("responses.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={busy}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
