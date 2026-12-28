"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, FlaskConical, Printer, Send, Sparkles, TestTube, Undo2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { SampleListRow, SampleStatus } from "@/lib/datasets";
import { ResultsFormSheet } from "./results-form-sheet";
import { SampleMoveDialog, type SampleMove } from "./sample-move-dialog";
import { sampleTone, useSoilResult } from "./soil-report";
import { useSamplePoints } from "./soil-data";
import { ClassifiedResults } from "./soil-values";

export function useSample(id: string | null) {
  return useQuery({
    queryKey: ["sample", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient().from("soil_samples_list").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

function useSampleHistory(id: string | null) {
  return useQuery({
    queryKey: ["sample-history", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("sample_status_history")
        .select("id, from_status, to_status, note, changed_at, labs(name)")
        .eq("sample_id", id!)
        .order("changed_at");
      if (error) throw error;
      return data;
    },
  });
}

function usePhotoUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["signed", "soil-photos", path],
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().storage.from("soil-photos").createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || "-"}</dd>
    </div>
  );
}

/** Which workflow buttons a status offers; the database checks the permission again. */
const MOVES: Record<SampleStatus, SampleMove[]> = {
  collected: ["dispatch"],
  dispatched: ["receive", "recall"],
  received: ["start"],
  in_analysis: [],
  results_uploaded: ["verify", "sendBack"],
  verified: ["approve", "sendBack"],
  approved: [],
};

const MOVE_ICON: Record<SampleMove, typeof Send> = {
  dispatch: Send,
  recall: Undo2,
  receive: Check,
  start: FlaskConical,
  verify: Check,
  approve: Check,
  sendBack: Undo2,
};

export function SampleSheet({
  sampleId,
  onOpenChange,
  onGenerate,
  mode = "samples",
}: {
  sampleId: string | null;
  /** The sample screen shows the sample, lab, date and status; measured values are on the lab screens. */
  mode?: "samples" | "lab" | "reports";
  onOpenChange: (open: boolean) => void;
  onGenerate?: (sample: SampleListRow) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const canEditSample = useCan("soil_samples", "edit");
  const canCreateResults = useCan("soil_results", "create");
  const canEditResults = useCan("soil_results", "edit");
  const canEnterResults = canCreateResults || canEditResults;
  const canApprove = useCan("soil_results", "approve");
  const canRecommend = useCan("recommendations", "create");
  const sample = useSample(sampleId);
  const s = sample.data;
  const history = useSampleHistory(sampleId);
  const result = useSoilResult(sampleId);
  const points = useSamplePoints(sampleId);
  const canReport = useCan("soil_reports", "create");
  const photo = usePhotoUrl(s?.photo_path);
  const [move, setMove] = useState<SampleMove | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);

  const status = (s?.status ?? "collected") as SampleStatus;
  const allowed = (m: SampleMove) => (m === "verify" || m === "approve" || m === "sendBack" ? canApprove : canEditSample);
  const moves = s && !s.deleted_at ? MOVES[status].filter(allowed) : [];
  const resultsEditable = mode !== "samples" && s && !s.deleted_at && canEnterResults && ["received", "in_analysis", "results_uploaded"].includes(status);

  return (
    <Sheet open={Boolean(sampleId)} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0">
        <SheetHeader className="border-b p-6">
          {s ? (
            <div className="space-y-3 pr-8">
              <div className="space-y-1">
                <SheetTitle className="font-mono text-lg">{s.sample_code}</SheetTitle>
                <SheetDescription>
                  {s.farmer_name} ({s.farmer_code}) - {s.farm_code}
                </SheetDescription>
                <div className="flex flex-wrap gap-1.5">
                  {s.deleted_at ? <StatusBadge tone="danger">{t("common.archived")}</StatusBadge> : null}
                  <StatusBadge tone={sampleTone[status]}>{t(`soil.status.${status}`)}</StatusBadge>
                  {s.lab_name ? <StatusBadge tone="neutral">{s.lab_name}</StatusBadge> : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {moves.map((m) => {
                  const Icon = MOVE_ICON[m];
                  return (
                    <Button key={m} size="sm" variant={m === "sendBack" || m === "recall" ? "outline" : "default"} onClick={() => setMove(m)}>
                      <Icon aria-hidden />
                      {t(`soil.moves.${m}.action`)}
                    </Button>
                  );
                })}
                {resultsEditable ? (
                  <Button size="sm" variant={result.data ? "outline" : "default"} onClick={() => setResultsOpen(true)}>
                    <FlaskConical aria-hidden />
                    {result.data ? t("soil.editResults") : t("soil.enterResults")}
                  </Button>
                ) : null}
                {status === "approved" && canReport && !s.deleted_at ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/soil/reports/new?sample=${s.id}`}>
                      <Printer aria-hidden />
                      {t("soilReport.create")}
                    </Link>
                  </Button>
                ) : null}
                {status === "approved" && canRecommend && onGenerate && !s.deleted_at ? (
                  <Button size="sm" onClick={() => onGenerate(s)}>
                    <Sparkles aria-hidden />
                    {t("recs.generate")}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <SheetTitle className="sr-only">{t("soil.detailTitle")}</SheetTitle>
              <Skeleton className="h-12 w-64" />
            </>
          )}
        </SheetHeader>
        {s ? (
          <Tabs defaultValue={result.data && mode !== "samples" ? "results" : "details"} key={s.id} className="min-h-0 flex-1 gap-0">
            <TabsList className="mx-6 mt-4">
              <TabsTrigger value="details">{t("soil.tabs.details")}</TabsTrigger>
              {mode !== "samples" ? <TabsTrigger value="results">{t("soil.tabs.results")}</TabsTrigger> : null}
              <TabsTrigger value="timeline">{t("soil.tabs.timeline")}</TabsTrigger>
              <TabsTrigger value="history">{t("soil.tabs.history")}</TabsTrigger>
            </TabsList>
            <ScrollArea className="min-h-0 flex-1">
              <TabsContent value="details" className="space-y-4 px-6 py-4">
                <dl className="divide-y">
                  <Detail label={t("soil.fields.farmer")}>{`${s.farmer_name ?? ""} (${s.farmer_code ?? ""})`}</Detail>
                  <Detail label={t("soil.fields.farm")}>{`${s.farm_code ?? ""}${s.farm_name ? ` - ${s.farm_name}` : ""}`}</Detail>
                  <Detail label={t("soil.fields.crop")}>{cropName(s.crop)}</Detail>
                  <Detail label={t("geo.region")}>{s.region_name}</Detail>
                  <Detail label={t("soil.fields.sampledOn")}>{s.sampled_on ? format.dateTime(new Date(`${s.sampled_on}T12:00:00`), { dateStyle: "medium" }) : null}</Detail>
                  <Detail label={t("soil.fields.depthCm")}>{s.depth_cm ? `${s.depth_cm} cm` : null}</Detail>
                  <Detail label={t("soil.fields.plot")}>{s.plot_is_whole_farm ? t("soil.wholeFarm") : s.plot_name}</Detail>
                  <Detail label={t("soil.fields.points")}>
                    {points.data?.length ? (
                      <ol className="space-y-0.5 tabular-nums">
                        {points.data.map((pt) => (
                          <li key={pt.id}>
                            {pt.position}. {pt.lat}, {pt.lng}
                            {pt.label ? <span className="text-muted-foreground"> ({pt.label})</span> : null}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                  </Detail>
                  <Detail label={t("soil.fields.collectedBy")}>{s.collected_by_name}</Detail>
                  <Detail label={t("soil.fields.lab")}>{s.lab_name}</Detail>
                  <Detail label={t("soil.fields.notes")}>{s.notes}</Detail>
                </dl>
                {photo.data ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
                  <img src={photo.data} alt={t("soil.photoAlt")} className="max-h-72 w-full rounded-lg border object-cover" />
                ) : null}
              </TabsContent>
              <TabsContent value="results" className="px-6 py-4">
                {result.isPending ? (
                  <Skeleton className="h-48" />
                ) : result.data ? (
                  <div className="space-y-3">
                    <ClassifiedResults sampleId={s.id ?? ""} />
                    <p className="text-xs text-muted-foreground">
                      {[result.data.lab_reference ? `${t("soil.fields.labReference")}: ${result.data.lab_reference}` : null, result.data.analysed_on ? `${t("soil.fields.analysedOn")}: ${result.data.analysed_on}` : null]
                        .filter(Boolean)
                        .join(" | ")}
                    </p>
                  </div>
                ) : (
                  <EmptyState icon={TestTube} title={t("soil.noResults")} description={t("soil.noResultsHint")} />
                )}
              </TabsContent>
              <TabsContent value="timeline" className="px-6 py-4">
                <ol className="relative space-y-4 border-l pl-6">
                  {(history.data ?? []).map((h) => (
                    <li key={h.id} className="relative">
                      <span aria-hidden className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-background bg-primary" />
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={sampleTone[h.to_status as SampleStatus]}>{t(`soil.status.${h.to_status as SampleStatus}`)}</StatusBadge>
                        <span className="text-xs text-muted-foreground tabular-nums">{format.dateTime(new Date(h.changed_at), { dateStyle: "medium", timeStyle: "short" })}</span>
                      </div>
                      {h.labs?.name && h.to_status === "dispatched" ? <p className="mt-1 text-sm">{h.labs.name}</p> : null}
                      {h.note ? <p className="mt-1 text-sm text-muted-foreground">{h.note}</p> : null}
                    </li>
                  ))}
                </ol>
              </TabsContent>
              <TabsContent value="history" className="px-6 py-4">
                <RecordHistory table="soil_samples" recordId={s.id ?? ""} />
              </TabsContent>
            </ScrollArea>
          </Tabs>
        ) : sample.isFetched && !s ? (
          <EmptyState icon={TestTube} title={t("soil.notFound")} className="m-6" />
        ) : null}
        {s ? (
          <>
            <SampleMoveDialog sample={{ id: s.id ?? "", sample_code: s.sample_code ?? "", lab_id: s.lab_id }} move={move} onOpenChange={(o) => !o && setMove(null)} />
            <ResultsFormSheet sample={{ id: s.id ?? "", sample_code: s.sample_code ?? "" }} result={result.data ?? null} open={resultsOpen} onOpenChange={setResultsOpen} />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
