"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops, useRegions } from "@/hooks/use-reference";
import { soilReportsDataset, type SoilReportListRow } from "@/lib/datasets";
import { SoilReportForm } from "./soil-report-form";

const col = createColumnHelper<typeof dataTableFeatures, SoilReportListRow>();

/** Soil reports list. "New" opens the report form; a row opens the report page. */
export function SoilReportsPage({ startNew = false, sampleId = null }: { startNew?: boolean; sampleId?: string | null }) {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const cropName = useCropNames();
  const canCreate = useCan("soil_reports", "create");
  const canDelete = useCan("soil_reports", "delete");
  const { state, update, setFilter } = useListState(soilReportsDataset as never);
  const query = useList(soilReportsDataset, state);
  const regions = useRegions();
  const crops = useCrops();
  const [adding, setAdding] = useState(startNew && canCreate);
  const archived = state.filters.archived === "1";

  const columns: DataTableColumn<SoilReportListRow>[] = [
    col.accessor("report_code", { header: t("soilReport.fields.code"), cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue()}</span> }),
    col.accessor("reported_on", {
      header: t("soilReport.fields.reported"),
      cell: (c) => (c.getValue() ? <span className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(`${c.getValue()}T12:00:00`), { dateStyle: "medium" })}</span> : <span className="text-muted-foreground">-</span>),
    }),
    col.accessor("farmer_name", {
      header: t("soilReport.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div>{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {c.row.original.sample_code} - {c.row.original.farm_code}
          </div>
        </div>
      ),
    }),
    col.accessor("field_name", { header: t("soilReport.fields.fieldName"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("crop", { header: t("soil.fields.crop"), cell: (c) => (c.getValue() ? cropName(c.getValue()) : <span className="text-muted-foreground">-</span>) }),
    col.accessor("programme_name", { header: t("soilReport.fields.programme"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span> }),
    col.accessor("status", {
      header: t("soilReport.fields.status"),
      cell: (c) => {
        if (c.row.original.deleted_at) return <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>;
        const s = c.getValue() === "final" ? "final" : "draft";
        return <StatusBadge tone={s === "final" ? "success" : "warning"}>{t(`soilReport.status.${s}`)}</StatusBadge>;
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.soilReports")}
        description={t("soil.reportsDescription")}
        actions={
          canCreate ? (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              {t("soilReport.newReport")}
            </Button>
          ) : null
        }
      />
      <DateRangeFilter />
      <DataTable
        tableId="soil-reports"
        toolbar={<ExportMenu dataset="soil-reports" module="soil_reports" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["report_code", "reported_on", "farmer_name", "status"]}
        searchPlaceholder={t("soil.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => r.id && router.push(`/soil/reports/${r.id}`)}
        filters={
          <>
            <FilterSelect
              label={t("soilReport.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={(["draft", "final"] as const).map((s) => ({ value: s, label: t(`soilReport.status.${s}`) }))}
              className="w-40"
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
            {canDelete ? (
              <Button variant={archived ? "secondary" : "ghost"} size="sm" onClick={() => setFilter("archived", archived ? undefined : "1")}>
                {archived ? t("common.showActive") : t("common.showArchived")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: FileText,
          title: filtered ? t("table.noMatches") : t("soilReport.empty"),
          description: filtered ? t("table.noMatchesHint") : undefined,
        }}
      />
      <SoilReportForm
        open={adding}
        onOpenChange={(o) => {
          setAdding(o);
          if (!o && startNew) router.replace("/soil/reports");
        }}
        report={null}
        sampleId={sampleId}
        onSaved={(id) => router.push(`/soil/reports/${id}`)}
      />
    </>
  );
}
