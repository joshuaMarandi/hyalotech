"use client";

import { useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { useCropNames, useCrops, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { recommendationsDataset, type RecommendationListRow } from "@/lib/datasets";
import { GenerateRecommendationDialog } from "./generate-dialog";
import { RecommendationSheet, recTone } from "./recommendation-sheet";

const col = createColumnHelper<typeof dataTableFeatures, RecommendationListRow>();
const STATUSES = ["in_review", "approved", "rejected"] as const;

export function RecommendationsPage({ initialOpen, initialFilters }: { initialOpen?: string; initialFilters: Record<string, string | undefined> }) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const canCreate = useCan("recommendations", "create");
  const canDelete = useCan("recommendations", "delete");
  const { state, update, setFilter, reset } = useListState(recommendationsDataset as never, { filters: initialFilters });
  const query = useList(recommendationsDataset, state);
  const regions = useRegions();
  const crops = useCrops();
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);
  const [generating, setGenerating] = useState(false);
  const [archive, setArchive] = useState<{ row: RecommendationListRow; restore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const archived = state.filters.archived === "1";

  const doArchive = async () => {
    if (!archive?.row.id) return;
    setBusy(true);
    const { error } = await createClient()
      .from("recommendations")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("recs.restored") : t("recs.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<RecommendationListRow>[] = [
    col.accessor("rec_code", { header: t("recs.fields.recId"), cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
    col.accessor("farmer_name", {
      header: t("soil.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div>{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {c.row.original.farm_code} - {c.row.original.sample_code}
          </div>
        </div>
      ),
    }),
    col.accessor("crop", { header: t("soil.fields.crop"), cell: (c) => cropName(c.getValue()) }),
    col.accessor("planting_date", {
      header: t("recs.fields.plantingDate"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(`${c.getValue()}T12:00:00`), { dateStyle: "medium" })}</span> : null),
    }),
    col.accessor("item_count", { header: t("recs.fields.items"), cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor("status", {
      header: t("recs.fields.status"),
      cell: (c) =>
        c.row.original.deleted_at ? (
          <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>
        ) : (
          <StatusBadge tone={recTone[c.getValue() ?? "in_review"]}>{t(`recs.status.${(c.getValue() ?? "in_review") as "in_review"}`)}</StatusBadge>
        ),
    }),
    col.accessor("created_at", {
      header: t("common.createdAt"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" })}</span> : null),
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

  return (
    <>
      <PageHeader
        title={t("nav.recommendations")}
        description={t("recs.description")}
        actions={
          <>
            {canCreate ? (
              <Button onClick={() => setGenerating(true)}>
                <Sparkles aria-hidden />
                {t("recs.generate")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="recommendations"
        toolbar={<ExportMenu dataset="recommendations" module="recommendations" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["rec_code", "farmer_name", "crop", "planting_date", "status", "created_at"]}
        searchPlaceholder={t("recs.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && setOpen(r.id)}
        filters={
          <>
            <FilterSelect
              label={t("recs.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={STATUSES.map((s) => ({ value: s, label: t(`recs.status.${s}`) }))}
              className="w-44"
            />
            <FilterSelect
              label={t("soil.fields.crop")}
              value={state.filters.crop}
              onChange={(v) => setFilter("crop", v)}
              options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
            />
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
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
          icon: ShieldCheck,
          title: filtered ? t("table.noMatches") : t("recs.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("recs.emptyDescription"),
        }}
      />
      <RecommendationSheet recId={open} onOpenChange={(o) => !o && setOpen(null)} />
      <GenerateRecommendationDialog open={generating} onOpenChange={setGenerating} onCreated={setOpen} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("recs.restoreTitle", { code: archive.row.rec_code ?? "" }) : t("recs.archiveTitle", { code: archive?.row.rec_code ?? "" })}
        description={archive?.restore ? t("recs.restoreDescription") : t("recs.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={busy}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
