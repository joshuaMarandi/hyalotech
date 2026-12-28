"use client";

import { useState } from "react";
import { Activity, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useRegions } from "@/hooks/use-reference";
import { activitiesDataset, type ActivityListRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { ACTIVITY_TYPES, type ActivityType } from "@/lib/validation";
import { ActivityFormDialog } from "./activity-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, ActivityListRow>();
const typeTone: Record<string, StatusTone> = {
  fertilizer: "info",
  foliar: "info",
  spraying: "warning",
  harvesting: "success",
  planting: "success",
};

export function ActivitiesPage() {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const canCreate = useCan("farm_activities", "create");
  const canEdit = useCan("farm_activities", "edit");
  const canDelete = useCan("farm_activities", "delete");
  const regions = useRegions();
  const { state, update, setFilter, reset } = useListState(activitiesDataset as never);
  const query = useList(activitiesDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; row: ActivityListRow | null }>({ open: false, row: null });
  const [archive, setArchive] = useState<ActivityListRow | null>(null);
  const [archiving, setArchiving] = useState(false);
  const edit = (row: ActivityListRow) => setDialog({ open: true, row });

  const doArchive = async () => {
    if (!archive?.id) return;
    setArchiving(true);
    const { error } = await createClient().from("farm_activities").update({ deleted_at: new Date().toISOString() }).eq("id", archive.id);
    setArchiving(false);
    if (error) return void toast.error(error.message);
    toast.success(t("activities.archived"));
    setArchive(null);
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<ActivityListRow>[] = [
    col.accessor("done_on", {
      header: t("activities.fields.doneOn"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.dateTime(new Date(`${c.getValue()}T00:00:00`), { dateStyle: "medium" }) : ""}</span>,
    }),
    col.accessor("activity_type", {
      header: t("activities.fields.type"),
      cell: (c) => <StatusBadge tone={typeTone[c.getValue() ?? ""] ?? "neutral"}>{t(`activities.types.${(c.getValue() ?? "other") as ActivityType}`)}</StatusBadge>,
    }),
    col.accessor("farmer_name", {
      header: t("activities.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.farmer_code}</div>
        </div>
      ),
    }),
    col.accessor("farm_code", {
      header: t("activities.fields.farm"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">
            {[c.row.original.plot_is_whole_farm ? t("activities.wholeFarm") : c.row.original.plot_name, c.row.original.crop ? cropName(c.row.original.crop) : null]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      ),
    }),
    col.accessor("plot_size_ha", {
      header: t("activities.fields.plotSize"),
      cell: (c) =>
        c.getValue() !== null && c.getValue() !== undefined ? (
          <span className="whitespace-nowrap tabular-nums">{t("activities.hectares", { n: format.number(Number(c.getValue()), { maximumFractionDigits: 2 }) })}</span>
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    }),
    col.accessor("labour_days", {
      header: t("activities.fields.labourUsed"),
      cell: (c) => {
        const r = c.row.original;
        const parts = [
          r.labour_workers !== null && r.labour_workers !== undefined ? t("activities.workers", { n: r.labour_workers }) : null,
          r.labour_days !== null && r.labour_days !== undefined ? t("activities.personDays", { n: format.number(Number(r.labour_days), { maximumFractionDigits: 2 }) }) : null,
        ].filter(Boolean);
        return parts.length ? <span className="whitespace-nowrap text-sm">{parts.join(", ")}</span> : <span className="text-muted-foreground">-</span>;
      },
    }),
    col.accessor("cost_tzs", {
      header: t("activities.fields.cost"),
      cell: (c) =>
        Number(c.getValue()) > 0 ? (
          <span className="whitespace-nowrap font-medium tabular-nums">{format.number(Number(c.getValue()), { style: "currency", currency: "TZS", maximumFractionDigits: 0 })}</span>
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => (
        <RowActions
          onEdit={canEdit ? () => edit(c.row.original) : undefined}
          onArchive={canDelete ? () => setArchive(c.row.original) : undefined}
        />
      ),
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.activities")}
        description={t("activities.description")}
        actions={
          <>
            {canCreate ? (
              <Button onClick={() => setDialog({ open: true, row: null })}>
                <Plus aria-hidden />
                {t("activities.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="farm-activities"
        toolbar={<ExportMenu dataset="farm-activities" module="farm_activities" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["done_on", "activity_type", "farmer_name", "farm_code", "plot_size_ha", "labour_days"]}
        searchPlaceholder={t("activities.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={canEdit ? edit : undefined}
        filters={
          <>
            <FilterSelect
              label={t("activities.fields.type")}
              value={state.filters.type}
              onChange={(v) => setFilter("type", v)}
              options={ACTIVITY_TYPES.map((a) => ({ value: a, label: t(`activities.types.${a}`) }))}
            />
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            <FilterSelect
              label={t("activities.fields.plan")}
              value={state.filters.plan}
              onChange={(v) => setFilter("plan", v)}
              options={[
                { value: "yes", label: t("activities.linkedToPlan") },
                { value: "no", label: t("activities.notLinked") },
              ]}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: Activity,
          title: filtered ? t("table.noMatches") : t("activities.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("activities.emptyDescription"),
        }}
      />
      <ActivityFormDialog open={dialog.open} activity={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
      <ConfirmDialog
        open={archive !== null}
        onOpenChange={(o) => !o && setArchive(null)}
        title={t("activities.archiveTitle")}
        description={t("activities.archiveText")}
        confirmLabel={t("common.archive")}
        destructive
        pending={archiving}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
