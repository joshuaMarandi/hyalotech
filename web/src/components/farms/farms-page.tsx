"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Map as MapIcon, Plus, Tractor, Upload } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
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
import { usePeopleLandDialogs } from "@/components/farmers/use-people-land-dialogs";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops, useDistricts, useOfficerOptions, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { farmsDataset, type FarmListRow } from "@/lib/datasets";
import { OWNERSHIP } from "./farm-form-sheet";
import { AreaValue } from "@/components/shared/area-value";

const col = createColumnHelper<typeof dataTableFeatures, FarmListRow>();

/** `creating` opens the new-farm form on arrival (the .../new address). */
export function FarmsPage({ creating = false }: { creating?: boolean } = {}) {
  const router = useRouter();
  const t = useTranslations();
  const queryClient = useQueryClient();
  const canCreate = useCan("farms", "create");
  const canEdit = useCan("farms", "edit");
  const canDelete = useCan("farms", "delete");
  const canSeeOfficers = useCan("field_officers", "view");
  const canSeeMap = useCan("farm_map", "view");
  const { state, update, setFilter, reset } = useListState(farmsDataset as never);
  const query = useList(farmsDataset, state);
  const { actions, dialogs } = usePeopleLandDialogs(creating ? { creating: "farm", onCreateClosed: () => router.replace("/farms") } : {});
  const [importOpen, setImportOpen] = useState(false);
  const [archive, setArchive] = useState<{ row: FarmListRow; restore: boolean } | null>(null);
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
      .from("farm_plots")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setArchiving(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("farms.restored") : t("farms.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<FarmListRow>[] = [
    col.accessor("farm_code", {
      header: t("farms.fields.farmId"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          {c.row.original.name ? <div className="text-xs text-muted-foreground">{c.row.original.name}</div> : null}
        </div>
      ),
    }),
    col.accessor("farmer_name", {
      header: t("farms.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div className="font-medium">{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">{c.row.original.farmer_code}</div>
        </div>
      ),
    }),
    col.accessor("crop", { header: t("farms.fields.crop"), cell: (c) => cropName(c.getValue()) }),
    col.accessor("size_ha", {
      header: t("farms.fields.sizeHa"),
      cell: (c) => (
        <div className="tabular-nums">
          <div>{c.getValue() === null ? "-" : <AreaValue m2={Number(c.getValue()) * 10000} />}</div>
          {c.row.original.boundary_area_ha !== null ? (
            <div className="text-xs text-muted-foreground">
              {t("farms.mappedLabel")} <AreaValue m2={Number(c.row.original.boundary_area_ha) * 10000} toggle={false} />
            </div>
          ) : null}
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
    col.display({
      id: "mapping",
      header: t("farms.fields.mapping"),
      cell: (c) => {
        const r = c.row.original;
        if (r.deleted_at) return <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>;
        if (r.boundary) return <StatusBadge tone="success">{t("farms.mapping.boundary")}</StatusBadge>;
        if (r.lat !== null) return <StatusBadge tone="info">{t("farms.mapping.point")}</StatusBadge>;
        return <StatusBadge tone="warning">{t("farms.mapping.none")}</StatusBadge>;
      },
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        return (
          <RowActions
            onView={() => row.id && actions.viewFarm(row.id)}
            onEdit={canEdit && !row.deleted_at ? () => actions.editFarm(row) : undefined}
            onArchive={canDelete && !row.deleted_at ? () => setArchive({ row, restore: false }) : undefined}
            onRestore={canDelete && row.deleted_at ? () => setArchive({ row, restore: true }) : undefined}
          />
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);
  const label = archive ? archive.row.farm_code ?? "" : "";

  return (
    <>
      <PageHeader
        title={t("nav.farms")}
        description={t("farms.description")}
        actions={
          <>
            {canSeeMap ? (
              <Button variant="outline" asChild>
                <Link href="/farm-map">
                  <MapIcon aria-hidden />
                  {t("nav.farmMap")}
                </Link>
              </Button>
            ) : null}
            {canCreate ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden />
                {t("common.import")}
              </Button>
            ) : null}
            {canCreate ? (
              <Button onClick={() => actions.addFarm()}>
                <Plus aria-hidden />
                {t("farms.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="farms"
        toolbar={<ExportMenu dataset="farms" module="farms" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["farm_code", "farmer_name", "crop", "size_ha", "region_name"]}
        searchPlaceholder={t("farms.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && actions.viewFarm(r.id)}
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
            <FilterSelect label={t("farms.fields.crop")} value={state.filters.crop} onChange={(v) => setFilter("crop", v)} options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))} />
            {canSeeOfficers ? (
              <FilterSelect label={t("farmers.fields.officer")} value={state.filters.officer} onChange={(v) => setFilter("officer", v)} options={officers.data ?? []} className="w-44" />
            ) : null}
            <FilterSelect
              label={t("farms.fields.ownership")}
              value={state.filters.ownership}
              onChange={(v) => setFilter("ownership", v)}
              options={OWNERSHIP.map((o) => ({ value: o, label: t(`farms.ownership.${o}`) }))}
              className="w-36"
            />
            <FilterSelect
              label={t("farms.fields.mapping")}
              value={state.filters.boundary}
              onChange={(v) => setFilter("boundary", v)}
              options={[
                { value: "yes", label: t("farms.mapping.boundary") },
                { value: "no", label: t("farms.mapping.noBoundary") },
              ]}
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
          icon: Tractor,
          title: filtered ? t("table.noMatches") : t("farms.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("farms.emptyDescription"),
          action:
            !filtered && canCreate ? (
              <Button onClick={() => actions.addFarm()}>
                <Plus aria-hidden />
                {t("farms.add")}
              </Button>
            ) : undefined,
        }}
      />
      {dialogs}
      <ImportDialog dataset="farms" title={t("farms.importTitle")} open={importOpen} onOpenChange={setImportOpen} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("farms.restoreTitle", { name: label }) : t("farms.archiveTitle", { name: label })}
        description={archive?.restore ? t("farms.restoreDescription") : t("farms.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={archiving}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
