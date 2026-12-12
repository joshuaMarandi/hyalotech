"use client";

import { useState } from "react";
import {
  Banknote,
  Bug,
  ChartColumn,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GraduationCap,
  Handshake,
  LifeBuoy,
  NotebookPen,
  Printer,
  Ruler,
  ShoppingCart,
  Sprout,
  Trash2,
  Tractor,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RankedBars, TimeColumns } from "@/components/dashboard/charts";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useSession } from "@/components/providers/session-provider";
import { useMoney } from "@/components/finance/shared";
import { useCropNames } from "@/hooks/use-reference";
import { exportableDatasets, savedReportsDataset, type ExportableDataset, type SavedReportRow } from "@/lib/datasets";
import { can, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import { savedReportSchema } from "@/lib/validation";

/** Shape returned by public.dashboard_stats() (migration 0024). */
type Stats = {
  farmers: number;
  farmers_female: number;
  farms: number;
  hectares: number;
  samples: number;
  recommendations: number;
  pest_scans: number;
  activities: number;
  orders: number;
  orders_value: number;
  sales_value: number;
  loans_outstanding: number;
  trainings: number;
  trained_farmers: number;
  tickets_open: number;
  linked_farmers: number;
  farmers_by_region: { region: string; count: number }[];
  farms_by_crop: { crop: string; count: number; hectares: number }[];
  registrations_by_month: { month: string; count: number }[];
};

const col = createColumnHelper<typeof dataTableFeatures, SavedReportRow>();

/** Headline figures over a date range, and saved reports (FR-RPT-01, FR-RPT-02). */
export function ReportsPage() {
  const t = useTranslations() as unknown as Translate;
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.reports")} description={t("reports.description")} />
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">{t("reports.tabs.overview")}</TabsTrigger>
          <TabsTrigger value="saved">{t("reports.tabs.saved")}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <Overview />
        </TabsContent>
        <TabsContent value="saved" className="mt-4">
          <SavedReports />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function yearStart() {
  return `${new Date().getFullYear()}-01-01`;
}
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Overview() {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const money = useMoney();
  const cropName = useCropNames();
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(todayIso());
  const valid = !from || !to || from <= to;

  const stats = useQuery({
    queryKey: ["dashboard-stats", from, to],
    enabled: valid,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("dashboard_stats", { p_from: from || undefined, p_to: to || undefined });
      if (error) throw error;
      return data as unknown as Stats;
    },
  });

  const n = (v: number | undefined) => format.number(v ?? 0);
  const s = stats.data;
  const tiles: { label: string; value: string; note?: string; icon: LucideIcon }[] = s
    ? [
        { label: t("reports.tiles.farmers"), value: n(s.farmers), note: t("reports.tiles.femaleNote", { count: s.farmers_female }), icon: Users },
        { label: t("reports.tiles.farms"), value: n(s.farms), icon: Tractor },
        { label: t("reports.tiles.hectares"), value: format.number(s.hectares ?? 0, { maximumFractionDigits: 1 }), icon: Ruler },
        { label: t("reports.tiles.samples"), value: n(s.samples), note: t("reports.tiles.recsNote", { count: s.recommendations }), icon: FlaskConical },
        { label: t("reports.tiles.pestScans"), value: n(s.pest_scans), icon: Bug },
        { label: t("reports.tiles.activities"), value: n(s.activities), icon: NotebookPen },
        { label: t("reports.tiles.orders"), value: n(s.orders), note: t("reports.tiles.ordersNote", { value: money(s.orders_value) }), icon: ShoppingCart },
        { label: t("reports.tiles.sales"), value: money(s.sales_value), icon: Sprout },
        { label: t("reports.tiles.loans"), value: money(s.loans_outstanding), note: t("reports.tiles.loansNote"), icon: Banknote },
        { label: t("reports.tiles.trainings"), value: n(s.trainings), note: t("reports.tiles.trainedNote", { count: s.trained_farmers }), icon: GraduationCap },
        { label: t("reports.tiles.linked"), value: n(s.linked_farmers), note: t("reports.tiles.linkedNote"), icon: Handshake },
        { label: t("reports.tiles.tickets"), value: n(s.tickets_open), note: t("reports.tiles.ticketsNote"), icon: LifeBuoy },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rep-from">{t("reports.from")}</Label>
          <Input id="rep-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="w-44" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rep-to">{t("reports.to")}</Label>
          <Input id="rep-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="w-44" aria-invalid={!valid} />
        </div>
        <Button variant="outline" onClick={() => (setFrom(yearStart()), setTo(todayIso()))}>
          {t("reports.thisYear")}
        </Button>
        <Button variant="ghost" onClick={() => (setFrom(""), setTo(""))}>
          {t("reports.allTime")}
        </Button>
        {!valid ? <p className="text-sm text-destructive">{t("validation.endAfterStart")}</p> : null}
      </div>
      <p className="text-xs text-muted-foreground">{t("reports.scopeNote")}</p>

      {stats.isError ? (
        <p className="text-sm text-destructive">{stats.error.message}</p>
      ) : !s ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {tiles.map((x) => (
              <div key={x.label} className="rounded-xl border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">{x.label}</span>
                  <x.icon className="size-4 text-muted-foreground" aria-hidden />
                </div>
                <p className="mt-2 text-xl font-semibold tracking-tight text-primary tabular-nums">{x.value}</p>
                {x.note ? <p className="mt-1 text-xs text-muted-foreground">{x.note}</p> : null}
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>{t("reports.charts.registrations")}</CardTitle>
                <CardDescription>{t("reports.charts.registrationsNote")}</CardDescription>
              </CardHeader>
              <CardContent>
                <TimeColumns data={(s.registrations_by_month ?? []).map((r) => ({ key: r.month, count: r.count }))} unit="month" countLabel="farmers" />
              </CardContent>
            </Card>
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>{t("reports.charts.byRegion")}</CardTitle>
              </CardHeader>
              <CardContent>
                <RankedBars data={(s.farmers_by_region ?? []).map((r) => ({ label: r.region, count: r.count }))} countLabel="farmers" />
              </CardContent>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t("reports.charts.byCrop")}</CardTitle>
              </CardHeader>
              <CardContent>
                <RankedBars data={(s.farms_by_crop ?? []).map((r) => ({ label: cropName(r.crop) || t("reports.noCrop"), count: r.count }))} countLabel="farms" />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

/** The URL parameters a saved report runs with. */
function reportParams(r: SavedReportRow): URLSearchParams {
  const p = new URLSearchParams();
  if (r.search) p.set("q", r.search);
  const sort = r.sort as { id?: string; desc?: boolean } | null;
  if (sort?.id) p.set("sort", `${sort.id}.${sort.desc ? "desc" : "asc"}`);
  const filters = (r.filters ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(filters)) if (typeof v === "string" && v) p.set(`f.${k}`, v);
  if (r.columns && r.columns.length > 0) p.set("cols", r.columns.join(","));
  return p;
}

function SavedReports() {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const { permissions, userId } = useSession();
  const queryClient = useQueryClient();
  const canDeleteAll = scopeOf(permissions, "reports", "delete") === "all";
  const [removing, setRemoving] = useState<SavedReportRow | null>(null);
  const [pending, setPending] = useState(false);
  const datasetLabel = (key: string | null) => (key ? t(`reports.datasets.${key}`) : "");
  const datasets = (Object.keys(exportableDatasets) as ExportableDataset[])
    .filter((k) => k !== "saved-reports" && can(permissions, exportableDatasets[k].module, "export"))
    .map((k) => ({ value: k, label: datasetLabel(k) }));
  const runnable = (r: SavedReportRow) =>
    Boolean(r.dataset && r.dataset in exportableDatasets && can(permissions, exportableDatasets[r.dataset as ExportableDataset].module, "export"));

  const columns: DataTableColumn<SavedReportRow>[] = [
    col.accessor("name", {
      header: t("reports.fields.name"),
      cell: (c) => (
        <div className="min-w-48">
          <div className="font-medium">{c.getValue()}</div>
          {c.row.original.description ? <div className="line-clamp-1 text-xs text-muted-foreground">{c.row.original.description}</div> : null}
        </div>
      ),
    }),
    col.accessor("dataset", { header: t("reports.fields.dataset"), cell: (c) => <span className="text-sm">{datasetLabel(c.getValue())}</span> }),
    col.accessor("filters", {
      header: t("reports.fields.filters"),
      cell: (c) => {
        const count = Object.values((c.getValue() ?? {}) as Record<string, unknown>).filter(Boolean).length + (c.row.original.search ? 1 : 0);
        return <span className="text-sm text-muted-foreground">{count === 0 ? t("reports.noFilters") : t("reports.filterCount", { count })}</span>;
      },
    }),
    col.accessor("owner_name", {
      header: t("reports.fields.owner"),
      cell: (c) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{c.row.original.owner_id === userId ? t("reports.you") : c.getValue()}</span>
          {c.row.original.shared ? <StatusBadge tone="info">{t("reports.shared")}</StatusBadge> : null}
        </div>
      ),
    }),
    col.accessor("updated_at", {
      header: t("reports.fields.updatedAt"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : ""}</span>,
    }),
    {
      id: "run",
      header: () => <span className="sr-only">{t("reports.run")}</span>,
      cell: ({ row }: { row: { original: SavedReportRow } }) => {
        const r = row.original;
        if (!runnable(r)) return <span className="text-xs text-muted-foreground">{t("reports.noAccess")}</span>;
        const p = reportParams(r);
        const xlsx = new URLSearchParams(p);
        xlsx.set("format", "xlsx");
        return (
          <Button variant="outline" size="sm" asChild onClick={(e) => e.stopPropagation()}>
            <a href={`/api/v1/export/${r.dataset}?${xlsx.toString()}`} download>
              <Download aria-hidden />
              {t("reports.run")}
            </a>
          </Button>
        );
      },
    } as DataTableColumn<SavedReportRow>,
  ];

  const fields: FieldSpec[] = [
    { name: "name", label: t("reports.fields.name"), type: "text", required: true },
    { name: "description", label: t("reports.fields.description"), type: "textarea", rows: 3 },
    { name: "shared", label: t("reports.fields.sharedLabel"), type: "switch", hint: t("reports.sharedHint") },
  ];

  const doRemove = async () => {
    if (!removing?.id) return;
    setPending(true);
    const { error } = await createClient().from("saved_reports").delete().eq("id", removing.id);
    setPending(false);
    if (error) return void toast.error(error.message);
    toast.success(t("reports.deleted"));
    setRemoving(null);
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  return (
    <>
    <ConfirmDialog
      open={removing !== null}
      onOpenChange={(o) => !o && setRemoving(null)}
      title={t("reports.deleteTitle", { name: removing?.name ?? "" })}
      description={t("reports.deleteDescription")}
      confirmLabel={t("reports.delete")}
      pending={pending}
      onConfirm={() => void doRemove()}
    />
    <CrudPage
      title={t("reports.tabs.saved")}
      prefix="reports.saved"
      icon={ChartColumn}
      module="reports"
      table="saved_reports"
      dataset={savedReportsDataset}
      datasetKey="saved-reports"
      columns={columns}
      sortable={["name", "dataset", "updated_at"]}
      canCreateOverride={false}
      noArchive
      above={<p className="text-sm text-muted-foreground">{t("reports.savedHelp")}</p>}
      filters={[
        { key: "dataset", label: t("reports.fields.dataset"), options: datasets },
        { key: "shared", label: t("reports.shared"), options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
      ]}
      rowActions={(r) => {
        const remove =
          r.owner_id === userId || canDeleteAll ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(r)}>
              <Trash2 aria-hidden />
              {t("reports.delete")}
            </DropdownMenuItem>
          ) : null;
        if (!runnable(r)) return remove;
        const p = reportParams(r);
        const xlsx = new URLSearchParams(p);
        xlsx.set("format", "xlsx");
        const csv = new URLSearchParams(p);
        csv.set("format", "csv");
        const pdf = new URLSearchParams(p);
        pdf.set("title", r.name ?? "");
        return (
          <>
            <DropdownMenuItem asChild>
              <a href={`/api/v1/export/${r.dataset}?${xlsx.toString()}`} download>
                <FileSpreadsheet aria-hidden />
                {t("table.exportExcel")}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={`/api/v1/export/${r.dataset}?${csv.toString()}`} download>
                <FileText aria-hidden />
                {t("table.exportCsv")}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={`/print/report/${r.dataset}?${pdf.toString()}`} target="_blank" rel="noopener">
                <Printer aria-hidden />
                {t("table.exportPdf")}
              </a>
            </DropdownMenuItem>
            {remove}
          </>
        );
      }}
      form={{
        fields,
        schema: savedReportSchema,
        toValues: (r) => ({ name: r?.name ?? "", description: r?.description ?? "", shared: Boolean(r?.shared) }),
        toRow: (v) => ({ name: String(v.name).trim(), description: String(v.description ?? "").trim() || null, shared: Boolean(v.shared) }),
      }}
    />
    </>
  );
}
