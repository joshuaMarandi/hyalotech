"use client";

import { Sprout } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { useCropOptions, useDay } from "@/components/finance/shared";
import { useCropNames } from "@/hooks/use-reference";
import { demoPlotsDataset, type DemoPlotRow } from "@/lib/datasets";
import { opts } from "@/lib/demo-plots/options";
import { createClient } from "@/lib/supabase/client";
import { useRegistrationForm } from "./registration";
import { demoStatusTone } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, DemoPlotRow>();

/** Demo plots: list, and the registration form for a new plot (route dialog or page). */
export function DemoPlotsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" }) {
  const t = useTranslations() as unknown as Translate;
  const tr = useTranslations("demo");
  const router = useRouter();
  const format = useFormatter();
  const day = useDay();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const form = useRegistrationForm();

  const columns: DataTableColumn<DemoPlotRow>[] = [
    col.accessor("plot_code", {
      header: tr("fields.code"),
      cell: (c) => (
        <div className="min-w-36">
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="font-medium">{c.row.original.name}</div>
        </div>
      ),
    }),
    col.accessor("status", {
      header: tr("fields.status"),
      cell: (c) => (
        <div className="space-y-1">
          <StatusBadge tone={demoStatusTone[c.getValue() ?? "draft"]}>{tr(`options.status.${(c.getValue() ?? "draft") as "draft"}`)}</StatusBadge>
          {c.row.original.awaiting_registration_review || c.row.original.awaiting_results_review ? (
            <div className="text-xs text-warning">{tr("awaitingReview")}</div>
          ) : null}
        </div>
      ),
    }),
    col.accessor("crop", { header: tr("fields.crop"), cell: (c) => cropName(c.getValue()) }),
    col.accessor("site_owner", {
      header: tr("fields.siteOwner"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue() ? tr(`options.siteOwner.${c.getValue() as "farmer"}`) : "-"}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.host_farmer_name ?? c.row.original.institution_name ?? ""}</div>
        </div>
      ),
    }),
    col.accessor("region_name", { header: tr("fields.region"), cell: (c) => [c.getValue(), c.row.original.village].filter(Boolean).join(", ") || "-" }),
    col.accessor("planted_on", { header: tr("fields.plantedOn"), cell: (c) => day(c.getValue()) || "-" }),
    col.accessor("next_visit_due", {
      header: tr("fields.nextVisit"),
      cell: (c) => {
        const v = c.getValue();
        if (!v) return "-";
        const late = v < new Date().toISOString().slice(0, 10);
        return <span className={late ? "font-medium text-danger" : ""}>{day(v)}</span>;
      },
    }),
    col.accessor("officer_name", { header: tr("fields.officer"), cell: (c) => c.getValue() ?? "-" }),
    col.accessor("total_cost_tzs", {
      header: tr("fields.totalCost"),
      cell: (c) => <span className="tabular-nums">{format.number(Number(c.getValue() ?? 0), { maximumFractionDigits: 0 })}</span>,
    }),
  ];

  return (
    <CrudPage<DemoPlotRow>
      title={t("nav.demoPlots")}
      prefix="demo"
      icon={Sprout}
      module="demo_plots"
      table="demo_plots"
      dataset={demoPlotsDataset}
      datasetKey="demo-plots"
      columns={columns}
      sortable={["plot_code", "status", "planted_on", "next_visit_due"]}
      phoneColumns={["plot_code", "status"]}
      filters={[
        { key: "status", label: tr("fields.status"), options: opts(t, "status") },
        { key: "crop", label: tr("fields.crop"), options: crops },
        { key: "review", label: tr("awaitingReview"), options: [{ value: "yes", label: t("common.yes") }] },
      ]}
      form={{ fields: form.fields, schema: form.schema, toValues: form.toValues, toRow: (v) => form.toRow(v), wide: true }}
      onRowClick={(r) => router.push(`/demo-plots/${r.id}`)}
      onArchive={async (r) => {
        const { error } = await createClient().rpc("archive_demo_plot", { p_plot: r.id! });
        if (error) return error.message;
      }}
      mode={mode}
      newRoute
    />
  );
}
