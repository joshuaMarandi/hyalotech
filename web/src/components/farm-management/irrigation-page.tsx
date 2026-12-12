"use client";

import { useState } from "react";
import { Droplets, Pause, Play, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useRegions } from "@/hooks/use-reference";
import { irrigationDataset, type IrrigationListRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  DUE_STATES,
  IRRIGATION_METHODS,
  IRRIGATION_STATUSES,
  type DueState,
  type IrrigationMethod,
  type IrrigationStatus,
} from "@/lib/validation";
import { IrrigationFormDialog } from "./irrigation-form-dialog";
import { IrrigationRunsDialog } from "./irrigation-runs-dialog";

const col = createColumnHelper<typeof dataTableFeatures, IrrigationListRow>();
const statusTone: Record<string, StatusTone> = { active: "success", paused: "warning", completed: "info", cancelled: "neutral" };
const dueTone: Record<DueState, StatusTone> = { overdue: "danger", today: "warning", upcoming: "neutral" };

/**
 * Irrigation schedules. A service provider sees only the schedules given to
 * them, so the same screen is their dashboard: what is due, and a quick way
 * to record each watering.
 */
export function IrrigationPage() {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const regions = useRegions();
  const canCreate = useCan("irrigation", "create");
  const canEdit = useCan("irrigation", "edit");
  const canDelete = useCan("irrigation", "delete");
  // Providers reach schedules without seeing farms; they record waterings and
  // pause or resume, but do not open the full form.
  const canViewFarms = useCan("farms", "view");
  const canPlan = canEdit && canViewFarms;
  const { state, update, setFilter, reset } = useListState(irrigationDataset as never);
  const query = useList(irrigationDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; row: IrrigationListRow | null }>({ open: false, row: null });
  const [runsFor, setRunsFor] = useState<IrrigationListRow | null>(null);
  const [archive, setArchive] = useState<IrrigationListRow | null>(null);
  const [archiving, setArchiving] = useState(false);

  const kpis = useQuery({
    queryKey: ["irrigation-kpis"],
    queryFn: async () => {
      const supabase = createClient();
      const count = async (due: DueState | null) => {
        let q = supabase.from("irrigation_schedules_list").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("status", "active");
        if (due) q = q.eq("due_state", due);
        const { count: n, error } = await q;
        if (error) throw error;
        return n ?? 0;
      };
      const [active, overdue, today, upcoming] = await Promise.all([count(null), count("overdue"), count("today"), count("upcoming")]);
      return { active, overdue, today, upcoming };
    },
  });

  const setStatus = async (row: IrrigationListRow, status: IrrigationStatus) => {
    const { error } = await createClient().from("irrigation_schedules").update({ status }).eq("id", row.id!);
    if (error) return void toast.error(error.message);
    toast.success(t("irrigation.statusChanged", { status: t(`irrigation.statuses.${status}`) }));
    await queryClient.invalidateQueries({ queryKey: ["list"] });
    await queryClient.invalidateQueries({ queryKey: ["irrigation-kpis"] });
  };

  const doArchive = async () => {
    if (!archive?.id) return;
    setArchiving(true);
    const { error } = await createClient().from("irrigation_schedules").update({ deleted_at: new Date().toISOString() }).eq("id", archive.id);
    setArchiving(false);
    if (error) return void toast.error(error.message);
    toast.success(t("irrigation.archived"));
    setArchive(null);
    await queryClient.invalidateQueries({ queryKey: ["list"] });
    await queryClient.invalidateQueries({ queryKey: ["irrigation-kpis"] });
  };

  const day = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00`), { dateStyle: "medium" }) : "");

  const columns: DataTableColumn<IrrigationListRow>[] = [
    col.accessor("next_due_on", {
      header: t("irrigation.fields.nextDue"),
      cell: (c) => {
        const due = c.row.original.due_state as DueState | null;
        return (
          <div className="whitespace-nowrap">
            <div className="tabular-nums">{due ? day(c.getValue()) : ""}</div>
            {due ? <StatusBadge tone={dueTone[due]}>{t(`irrigation.due.${due}`)}</StatusBadge> : null}
          </div>
        );
      },
    }),
    col.accessor("farmer_name", {
      header: t("irrigation.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">
            {[c.row.original.farmer_code, c.row.original.village_name].filter(Boolean).join(" · ")}
          </div>
        </div>
      ),
    }),
    col.accessor("farm_code", {
      header: t("irrigation.fields.farm"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.crop ? cropName(c.row.original.crop) : ""}</div>
        </div>
      ),
    }),
    col.accessor("method", {
      header: t("irrigation.fields.method"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{t(`irrigation.methods.${(c.getValue() ?? "other") as IrrigationMethod}`)}</div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {[
                t("irrigation.everyNDays", { count: r.every_days ?? 1 }),
                r.duration_minutes ? t("irrigation.minutes", { count: r.duration_minutes }) : null,
                r.volume_litres ? `${format.number(Number(r.volume_litres))} L` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        );
      },
    }),
    col.accessor("last_done_on", {
      header: t("irrigation.fields.lastDone"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span>,
    }),
    col.accessor("provider_name", {
      header: t("irrigation.fields.provider"),
      cell: (c) => c.getValue() ?? <span className="text-muted-foreground">{t("irrigation.noProvider")}</span>,
    }),
    col.accessor("status", {
      header: t("irrigation.fields.status"),
      cell: (c) => (
        <StatusBadge tone={statusTone[c.getValue() ?? ""] ?? "neutral"}>{t(`irrigation.statuses.${(c.getValue() ?? "active") as IrrigationStatus}`)}</StatusBadge>
      ),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const r = c.row.original;
        return (
          <RowActions
            onView={() => setRunsFor(r)}
            onEdit={canPlan ? () => setDialog({ open: true, row: r }) : undefined}
            onArchive={canDelete ? () => setArchive(r) : undefined}
          >
            {canEdit && r.status === "active" ? (
              <DropdownMenuItem onSelect={() => void setStatus(r, "paused")}>
                <Pause aria-hidden />
                {t("irrigation.pause")}
              </DropdownMenuItem>
            ) : null}
            {canEdit && r.status === "paused" ? (
              <DropdownMenuItem onSelect={() => void setStatus(r, "active")}>
                <Play aria-hidden />
                {t("irrigation.resume")}
              </DropdownMenuItem>
            ) : null}
          </RowActions>
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);
  const tiles: { key: DueState | "active"; value: number | undefined; tone: string }[] = [
    { key: "overdue", value: kpis.data?.overdue, tone: "text-destructive" },
    { key: "today", value: kpis.data?.today, tone: "text-warning" },
    { key: "upcoming", value: kpis.data?.upcoming, tone: "" },
    { key: "active", value: kpis.data?.active, tone: "" },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.irrigation")}
        description={query.data ? t("irrigation.count", { count: query.data.total }) : t("irrigation.description")}
        actions={
          <>
            <ExportMenu dataset="irrigation" module="irrigation" state={state} />
            {canCreate ? (
              <Button onClick={() => setDialog({ open: true, row: null })}>
                <Plus aria-hidden />
                {t("irrigation.add")}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => {
          const selected = tile.key === "active" ? !state.filters.due && state.filters.status === "active" : state.filters.due === tile.key;
          return (
            <button
              key={tile.key}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                if (tile.key === "active") {
                  setFilter("due", undefined);
                  setFilter("status", selected ? undefined : "active");
                } else {
                  setFilter("due", selected ? undefined : tile.key);
                }
              }}
              className={cn(
                "rounded-lg border bg-card p-3 text-left shadow-sm transition-colors hover:bg-muted/50",
                selected && "border-primary ring-1 ring-primary",
              )}
            >
              <div className="text-xs text-muted-foreground">{t(`irrigation.tiles.${tile.key}`)}</div>
              <div className={cn("text-2xl font-semibold tabular-nums", tile.tone)}>{tile.value ?? "-"}</div>
            </button>
          );
        })}
      </div>

      <DataTable
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["next_due_on", "farmer_name", "farm_code", "last_done_on", "provider_name", "status"]}
        searchPlaceholder={t("irrigation.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => setRunsFor(r)}
        filters={
          <>
            <FilterSelect
              label={t("irrigation.fields.due")}
              value={state.filters.due}
              onChange={(v) => setFilter("due", v)}
              options={DUE_STATES.map((d) => ({ value: d, label: t(`irrigation.due.${d}`) }))}
            />
            <FilterSelect
              label={t("irrigation.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={IRRIGATION_STATUSES.map((s) => ({ value: s, label: t(`irrigation.statuses.${s}`) }))}
            />
            <FilterSelect
              label={t("irrigation.fields.method")}
              value={state.filters.method}
              onChange={(v) => setFilter("method", v)}
              options={IRRIGATION_METHODS.map((m) => ({ value: m, label: t(`irrigation.methods.${m}`) }))}
            />
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: Droplets,
          title: filtered ? t("table.noMatches") : t("irrigation.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("irrigation.emptyDescription"),
        }}
      />
      <IrrigationFormDialog open={dialog.open} schedule={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
      <IrrigationRunsDialog
        schedule={runsFor}
        canRecord={canEdit || canCreate}
        onOpenChange={(o) => !o && setRunsFor(null)}
      />
      <ConfirmDialog
        open={archive !== null}
        onOpenChange={(o) => !o && setArchive(null)}
        title={t("irrigation.archiveTitle")}
        description={t("irrigation.archiveText")}
        confirmLabel={t("common.archive")}
        destructive
        pending={archiving}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
