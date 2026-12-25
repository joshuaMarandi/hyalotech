"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Upload, Users } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ImportDialog } from "@/components/shared/import-dialog";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops, useDistricts, useOfficerOptions, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { farmersDataset, type FarmerListRow } from "@/lib/datasets";
import { createColumnHelper } from "@tanstack/react-table";
import { usePeopleLandDialogs } from "./use-people-land-dialogs";

const col = createColumnHelper<typeof dataTableFeatures, FarmerListRow>();

/** `creating` opens the new-farmer form on arrival (the .../new address). */
export function FarmersPage({ creating = false }: { creating?: boolean } = {}) {
  const router = useRouter();
  const t = useTranslations();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const canCreate = useCan("farmers", "create");
  const canEdit = useCan("farmers", "edit");
  const canDelete = useCan("farmers", "delete");
  const canSeeOfficers = useCan("field_officers", "view");
  const { state, update, setFilter, reset } = useListState(farmersDataset as never);
  const query = useList(farmersDataset, state);
  const { actions, dialogs } = usePeopleLandDialogs(creating ? { creating: "farmer", onCreateClosed: () => router.replace("/farmers") } : {});
  const [importOpen, setImportOpen] = useState(false);
  const [archive, setArchive] = useState<{ row: FarmerListRow; restore: boolean } | null>(null);
  const [archiving, setArchiving] = useState(false);

  const regions = useRegions();
  const districts = useDistricts(state.filters.region ? Number(state.filters.region) : null);
  const crops = useCrops();
  const officers = useOfficerOptions(canSeeOfficers);
  const cropName = useCropNames();
  const archived = state.filters.archived === "1";

  const doArchive = async () => {
    if (!archive?.row.id) return;
    setArchiving(true);
    const { error } = await createClient()
      .from("farmers")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setArchiving(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("farmers.restored") : t("farmers.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<FarmerListRow>[] = [
    col.accessor("farmer_code", { header: t("farmers.fields.farmerId"), cell: (c) => <span className="font-mono text-xs">{c.getValue()}</span> }),
    col.accessor("full_name", {
      header: t("farmers.fields.fullName"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.phone}</div>
        </div>
      ),
    }),
    col.accessor("region_name", {
      header: t("geo.location"),
      cell: (c) => (
        <div className="min-w-32">
          <div>{c.row.original.village_name ?? c.row.original.district_name}</div>
          <div className="text-xs text-muted-foreground">{[c.row.original.district_name, c.getValue()].filter(Boolean).join(", ")}</div>
        </div>
      ),
    }),
    col.accessor("crops", {
      header: t("farmers.fields.crops"),
      cell: (c) => <span className="line-clamp-2 max-w-48">{(c.getValue() ?? []).map(cropName).join(", ")}</span>,
    }),
    col.accessor("farm_count", {
      header: t("farmers.fields.farms"),
      cell: (c) => (
        <span className="tabular-nums">
          {c.getValue() ?? 0}
          <span className="text-xs text-muted-foreground"> / {format.number(Number(c.row.original.total_ha ?? 0), { maximumFractionDigits: 1 })} ha</span>
        </span>
      ),
    }),
    ...(canSeeOfficers
      ? [col.accessor("officer_names", { header: t("farmers.fields.officer"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> })]
      : []),
    col.accessor("status", {
      header: t("farmers.fields.status"),
      cell: (c) =>
        c.row.original.deleted_at ? (
          <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>
        ) : (
          <StatusBadge tone={c.getValue() === "active" ? "success" : "neutral"}>{t(`farmers.status.${c.getValue() === "inactive" ? "inactive" : "active"}`)}</StatusBadge>
        ),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        return (
          <RowActions
            onView={() => row.id && actions.viewFarmer(row.id)}
            onEdit={canEdit && !row.deleted_at ? () => actions.editFarmer(row) : undefined}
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
        title={t("nav.farmers")}
        description={t("farmers.description")}
        actions={
          <>
            {canCreate ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden />
                {t("common.import")}
              </Button>
            ) : null}
            {canCreate ? (
              <Button onClick={actions.addFarmer}>
                <Plus aria-hidden />
                {t("farmers.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="farmers"
        toolbar={<ExportMenu dataset="farmers" module="farmers" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["farmer_code", "full_name", "region_name", "farm_count"]}
        searchPlaceholder={t("farmers.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && actions.viewFarmer(r.id)}
        filters={
          <>
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => update({ filters: { ...state.filters, region: v, district: undefined } })}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            {state.filters.region ? (
              <FilterSelect
                label={t("geo.district")}
                value={state.filters.district}
                onChange={(v) => setFilter("district", v)}
                options={(districts.data ?? []).map((d) => ({ value: String(d.id), label: d.name }))}
              />
            ) : null}
            <FilterSelect label={t("farmers.fields.crops")} value={state.filters.crop} onChange={(v) => setFilter("crop", v)} options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))} />
            {canSeeOfficers ? (
              <FilterSelect label={t("farmers.fields.officer")} value={state.filters.officer} onChange={(v) => setFilter("officer", v)} options={officers.data ?? []} className="w-44" />
            ) : null}
            <FilterSelect
              label={t("farmers.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={[
                { value: "active", label: t("farmers.status.active") },
                { value: "inactive", label: t("farmers.status.inactive") },
              ]}
              className="w-36"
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
          icon: Users,
          title: filtered ? t("table.noMatches") : t("farmers.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("farmers.emptyDescription"),
          action:
            !filtered && canCreate ? (
              <Button onClick={actions.addFarmer}>
                <Plus aria-hidden />
                {t("farmers.add")}
              </Button>
            ) : undefined,
        }}
      />
      {dialogs}
      <ImportDialog dataset="farmers" title={t("farmers.importTitle")} open={importOpen} onOpenChange={setImportOpen} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("farmers.restoreTitle", { name: archive.row.full_name ?? "" }) : t("farmers.archiveTitle", { name: archive?.row.full_name ?? "" })}
        description={archive?.restore ? t("farmers.restoreDescription") : t("farmers.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={archiving}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
