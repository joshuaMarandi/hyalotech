"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, FileSpreadsheet, Pencil, Printer, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { RecordTitle } from "@/components/layout/page-context";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import { loadSoilReport } from "@/lib/soil/report-data";
import { SoilReportForm } from "./soil-report-form";
import { SoilRecommendationsView, SoilReportView } from "./soil-report-view";

type Pending = "final" | "draft" | "archive";

export function useSoilReport(id: string) {
  return useQuery({ queryKey: ["soil-report", id], queryFn: () => loadSoilReport(createClient(), id) });
}

/** One soil report: the full report with its actions and change history. */
export function SoilReportRecord({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canEdit = useCan("soil_reports", "edit");
  const canApprove = useCan("soil_reports", "approve");
  const canExport = useCan("soil_reports", "export");
  const query = useSoilReport(id);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [part, setPart] = useState<"report" | "recommendations">("report");
  const data = query.data;
  const report = data?.report;

  const run = async () => {
    if (!confirm || !report) return;
    setBusy(true);
    const patch = confirm === "archive" ? { deleted_at: new Date().toISOString() } : { status: confirm };
    const { error } = await createClient().from("soil_reports").update(patch).eq("id", report.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(t(confirm === "archive" ? "soilReport.toasts.archived" : confirm === "final" ? "soilReport.toasts.final" : "soilReport.toasts.draft"));
    setConfirm(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
    if (confirm === "archive") router.push("/soil/reports");
    else void queryClient.invalidateQueries({ queryKey: ["soil-report", id] });
  };

  if (query.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="ml-auto h-9 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (query.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{query.error.message}</p>;
  if (!data || !report) return <p className="text-sm text-muted-foreground">{t("soilReport.notFound")}</p>;

  const isFinal = report.status === "final";

  return (
    <div className="space-y-6">
      <RecordTitle name={report.report_code} />
      <PageHeader
        title={t("nav.soilReports")}
        actions={
          <>
            {canEdit ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                {t("soilReport.actions.edit")}
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <Link href={`/print/soil-report/${report.id}?part=${part}`} target="_blank" rel="noopener">
                <Printer aria-hidden />
                {t("soilReport.actions.print")}
              </Link>
            </Button>
            {canExport ? (
              <Button variant="outline" asChild>
                <a href={`/api/v1/soil-reports/${report.id}/xlsx`} download>
                  <FileSpreadsheet aria-hidden />
                  {t("soilReport.actions.excel")}
                </a>
              </Button>
            ) : null}
            {canApprove && !isFinal ? (
              <Button onClick={() => setConfirm("final")}>
                <CheckCircle2 aria-hidden />
                {t("soilReport.actions.final")}
              </Button>
            ) : null}
            {canApprove && isFinal ? (
              <Button variant="outline" onClick={() => setConfirm("draft")}>
                <Undo2 aria-hidden />
                {t("soilReport.actions.draft")}
              </Button>
            ) : null}
            {canEdit ? (
              <Button variant="ghost" onClick={() => setConfirm("archive")}>
                <Archive aria-hidden />
                {t("soilReport.actions.archive")}
              </Button>
            ) : null}
          </>
        }
      />
      <Tabs value={part} onValueChange={(v) => setPart(v as typeof part)}>
        <TabsList>
          <TabsTrigger value="report">{t("soilReport.title")}</TabsTrigger>
          <TabsTrigger value="recommendations">{t("soilReport.recommendationsTitle")}</TabsTrigger>
        </TabsList>
        <TabsContent value="report">
          <Card>
            <CardContent className="p-4 md:p-6">
              <SoilReportView data={data} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="recommendations">
          <Card>
            <CardContent className="p-4 md:p-6">
              <SoilRecommendationsView data={data} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {canEdit ? <RecordHistory table="soil_reports" recordId={report.id} /> : null}
      <SoilReportForm open={editing} onOpenChange={setEditing} report={report} />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm ? t(`soilReport.confirm.${confirm}Title`) : ""}
        description={confirm ? t(`soilReport.confirm.${confirm}Text`) : ""}
        confirmLabel={confirm ? t(`soilReport.actions.${confirm}`) : ""}
        destructive={confirm === "archive"}
        pending={busy}
        onConfirm={() => void run()}
      />
    </div>
  );
}
