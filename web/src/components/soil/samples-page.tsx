"use client";

import { useState } from "react";
import { FileUp, Plus, TestTube } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { GenerateRecommendationDialog } from "@/components/recommendations/generate-dialog";
import { useCropNames, useCrops, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { LAB_STAGES, SAMPLE_STATUSES, samplesDataset, type SampleListRow, type SampleStatus } from "@/lib/datasets";
import { SampleFormDialog } from "./sample-form-dialog";
import { useLabs } from "./sample-move-dialog";
import { SampleSheet } from "./sample-sheet";
import { sampleTone } from "./soil-report";

const col = createColumnHelper<typeof dataTableFeatures, SampleListRow>();

export type SamplesMode = "samples" | "lab" | "reports";

const STAGE: Record<SamplesMode, string | undefined> = {
  samples: undefined,
  lab: LAB_STAGES.join(","),
  reports: "approved",
};

export function SamplesPage({ mode }: { mode: SamplesMode }) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const canCreate = useCan("soil_samples", "create");
  const canDelete = useCan("soil_samples", "delete");
  const canImport = useCan("soil_results", "create");
  const { state, update, setFilter } = useListState(samplesDataset as never, { filters: { stage: STAGE[mode] } });
  const query = useList(samplesDataset, state);
  const regions = useRegions();
  const crops = useCrops();
  const labs = useLabs();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [generateFor, setGenerateFor] = useState<SampleListRow | null>(null);
  const [archive, setArchive] = useState<{ row: SampleListRow; restore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const archived = state.filters.archived === "1";
  const statuses: readonly SampleStatus[] = mode === "lab" ? LAB_STAGES : mode === "reports" ? ["approved"] : SAMPLE_STATUSES;

  const doArchive = async () => {
    if (!archive?.row.id) return;
    setBusy(true);
    const { error } = await createClient()
      .from("soil_samples")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("soil.restored") : t("soil.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<SampleListRow>[] = [
    col.accessor("sample_code", { header: t("soil.fields.sampleId"), cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
    col.accessor("sampled_on", {
      header: t("soil.fields.sampledOn"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(`${c.getValue()}T12:00:00`), { dateStyle: "medium" })}</span> : null),
    }),
    col.accessor("farmer_name", {
      header: t("soil.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div>{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {c.row.original.farm_code} - {cropName(c.row.original.crop)}
          </div>
        </div>
      ),
    }),
    col.accessor("region_name", { header: t("geo.region"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("lab_name", { header: t("soil.fields.lab"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("ph", {
      header: t("soil.params.ph"),
      cell: (c) => (c.getValue() !== null ? <span className="tabular-nums">{format.number(c.getValue()!, { maximumFractionDigits: 2 })}</span> : <span className="text-muted-foreground">-</span>),
    }),
    col.accessor("status", {
      header: t("soil.fields.status"),
      cell: (c) => {
        if (c.row.original.deleted_at) return <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>;
        const s = (c.getValue() ?? "collected") as SampleStatus;
        return <StatusBadge tone={sampleTone[s]}>{t(`soil.status.${s}`)}</StatusBadge>;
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
            onArchive={canDelete && !row.deleted_at && mode === "samples" ? () => setArchive({ row, restore: false }) : undefined}
            onRestore={canDelete && row.deleted_at ? () => setArchive({ row, restore: true }) : undefined}
          />
        );
      },
    }),
  ];

  const filtered = state.q || Object.entries(state.filters).some(([k, v]) => k !== "stage" && Boolean(v));
  const title = { samples: t("nav.soilSamples"), lab: t("nav.labResults"), reports: t("nav.soilReports") }[mode];
  const description = { samples: t("soil.description"), lab: t("soil.labDescription"), reports: t("soil.reportsDescription") }[mode];

  return (
    <>
      <PageHeader
        title={title}
        description={query.data ? t("soil.count", { count: query.data.total }) : description}
        actions={
          <>
            <ExportMenu dataset="soil-samples" module={mode === "lab" ? "soil_results" : mode === "reports" ? "soil_reports" : "soil_samples"} state={state} />
            {mode === "lab" && canImport ? (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <FileUp aria-hidden />
                {t("soil.importResults")}
              </Button>
            ) : null}
            {mode === "samples" && canCreate ? (
              <Button onClick={() => setAdding(true)}>
                <Plus aria-hidden />
                {t("soil.add")}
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
        sortable={["sample_code", "sampled_on", "farmer_name", "region_name", "lab_name", "ph", "status"]}
        searchPlaceholder={t("soil.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && setOpen(r.id)}
        filters={
          <>
            {statuses.length > 1 ? (
              <FilterSelect
                label={t("soil.fields.status")}
                value={state.filters.status}
                onChange={(v) => setFilter("status", v)}
                options={statuses.map((s) => ({ value: s, label: t(`soil.status.${s}`) }))}
                className="w-44"
              />
            ) : null}
            <FilterSelect
              label={t("soil.fields.lab")}
              value={state.filters.lab}
              onChange={(v) => setFilter("lab", v)}
              options={(labs.data ?? []).map((l) => ({ value: String(l.id), label: l.name }))}
              className="w-48"
            />
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            <FilterSelect
              label={t("soil.fields.crop")}
              value={state.filters.crop}
              onChange={(v) => setFilter("crop", v)}
              options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
            />
            <Input
              type="date"
              className="h-8 w-38"
              aria-label={t("soil.from")}
              title={t("soil.from")}
              value={state.filters.from ?? ""}
              onChange={(e) => setFilter("from", e.target.value || undefined)}
            />
            <Input
              type="date"
              className="h-8 w-38"
              aria-label={t("soil.to")}
              title={t("soil.to")}
              value={state.filters.to ?? ""}
              onChange={(e) => setFilter("to", e.target.value || undefined)}
            />
            {canDelete && mode === "samples" ? (
              <Button variant={archived ? "secondary" : "ghost"} size="sm" onClick={() => setFilter("archived", archived ? undefined : "1")}>
                {archived ? t("common.showActive") : t("common.showArchived")}
              </Button>
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={() => update({ q: "", filters: { stage: STAGE[mode] } })}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: TestTube,
          title: filtered ? t("table.noMatches") : t(`soil.empty.${mode}.title`),
          description: filtered ? t("table.noMatchesHint") : t(`soil.empty.${mode}.description`),
        }}
      />
      <SampleSheet sampleId={open} onOpenChange={(o) => !o && setOpen(null)} onGenerate={(s) => setGenerateFor(s)} />
      <SampleFormDialog open={adding} onOpenChange={setAdding} onCreated={(id) => setOpen(id)} />
      {mode === "lab" ? <ImportDialog dataset="soil-results" title={t("soil.importResults")} open={importing} onOpenChange={setImporting} /> : null}
      <GenerateRecommendationDialog open={Boolean(generateFor)} sample={generateFor} onOpenChange={(o) => !o && setGenerateFor(null)} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("soil.restoreTitle", { code: archive.row.sample_code ?? "" }) : t("soil.archiveTitle", { code: archive?.row.sample_code ?? "" })}
        description={archive?.restore ? t("soil.restoreDescription") : t("soil.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={busy}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
