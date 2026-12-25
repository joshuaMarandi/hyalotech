"use client";

import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCropNames, useCrops, useRegions } from "@/hooks/use-reference";
import { SCAN_STATUSES, scansDataset, type ScanListRow } from "@/lib/datasets";
import { ScanReviewSheet, scanTone } from "./scan-review-sheet";

const col = createColumnHelper<typeof dataTableFeatures, ScanListRow>();

export function ScansPage({ initialFilters }: { initialFilters: Record<string, string | undefined> }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const cropName = useCropNames();
  const crops = useCrops();
  const regions = useRegions();
  const { state, update, setFilter, reset } = useListState(scansDataset as never, { filters: initialFilters });
  const query = useList(scansDataset, state);
  const [open, setOpen] = useState<ScanListRow | null>(null);
  const name = (en: string | null, sw: string | null) => (locale === "sw" ? sw || en : en || sw);

  const columns: DataTableColumn<ScanListRow>[] = [
    col.accessor("scan_code", { header: t("scans.fields.scanId"), cell: (c) => <span className="font-medium tabular-nums">{c.getValue()}</span> }),
    col.accessor("created_at", {
      header: t("common.createdAt"),
      cell: (c) => (c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : ""),
    }),
    col.accessor("farmer_name", {
      header: t("soil.fields.farmer"),
      cell: (c) => (
        <div className="min-w-36">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.farmer_code}</div>
        </div>
      ),
    }),
    col.accessor("crop", { header: t("soil.fields.crop"), cell: (c) => cropName(c.getValue()) }),
    col.accessor((r) => name(r.final_name_en ?? r.top_name_en, r.final_name_sw ?? r.top_name_sw), {
      id: "diagnosis",
      header: t("scans.fields.diagnosis"),
      cell: (c) => c.getValue() ?? <span className="text-muted-foreground">-</span>,
    }),
    col.accessor("confidence", {
      header: t("scans.fields.confidence"),
      cell: (c) => (c.getValue() === null ? "" : <span className="tabular-nums">{format.number(c.getValue()!, { style: "percent" })}</span>),
    }),
    col.accessor("status", {
      header: t("scans.fields.status"),
      cell: (c) => <StatusBadge tone={scanTone[c.getValue() ?? "pending"]}>{t(`scans.statuses.${(c.getValue() ?? "pending") as "pending"}`)}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => <RowActions onView={() => setOpen(c.row.original)} />,
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.pestScans")}
        description={t("scans.description")}
      />
      <DateRangeFilter />
      <DataTable
        tableId="pest-scans"
        toolbar={<ExportMenu dataset="pest-scans" module="pest_scans" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["scan_code", "created_at", "farmer_name", "confidence", "status"]}
        searchPlaceholder={t("scans.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => setOpen(r)}
        filters={
          <>
            <FilterSelect
              label={t("scans.fields.status")}
              value={state.filters.status}
              onChange={(v) => setFilter("status", v)}
              options={SCAN_STATUSES.map((s) => ({ value: s, label: t(`scans.statuses.${s}`) }))}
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
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: ScanSearch, title: filtered ? t("table.noMatches") : t("scans.emptyTitle"), description: filtered ? t("table.noMatchesHint") : t("scans.emptyDescription") }}
      />
      <ScanReviewSheet scan={open} onOpenChange={(o) => !o && setOpen(null)} />
    </>
  );
}
