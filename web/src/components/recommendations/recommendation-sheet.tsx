"use client";

import { useState } from "react";
import { Check, FileText, Pencil, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan } from "@/components/providers/session-provider";
import { classTone } from "@/components/soil/soil-report";
import { useCropNames } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { EngineOutput } from "@/lib/soil/engine";
import { RecDecisionDialog, type RecDecision } from "./decision-dialog";
import { RecEditSheet } from "./edit-sheet";

export const recTone: Record<string, StatusTone> = { draft: "neutral", in_review: "warning", approved: "success", rejected: "danger" };

function useRecommendation(id: string | null) {
  return useQuery({
    queryKey: ["recommendation", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient().from("recommendations_list").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: full, error: e2 } = await createClient().from("recommendations").select("engine, explanation, ai_status, ai_draft").eq("id", id!).single();
      if (e2) throw e2;
      return { ...data, ...full, engine: full.engine as unknown as EngineOutput };
    },
  });
}

function useItems(id: string | null) {
  return useQuery({
    queryKey: ["rec-items", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const db = createClient();
      const [items, calendar] = await Promise.all([
        db.from("recommendation_items").select("*").eq("recommendation_id", id!).order("position"),
        db.from("application_calendar").select("*").eq("recommendation_id", id!).order("due_on"),
      ]);
      if (items.error) throw items.error;
      if (calendar.error) throw calendar.error;
      return { items: items.data, calendar: calendar.data };
    },
  });
}

function useReviews(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["rec-reviews", id],
    enabled: Boolean(id) && enabled,
    queryFn: async () => {
      const { data, error } = await createClient().from("recommendation_reviews").select("*").eq("recommendation_id", id!).order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

const reviewTone: Record<string, StatusTone> = { generated: "info", edited: "neutral", approved: "success", rejected: "danger", reopened: "warning" };

export function RecommendationSheet({ recId, onOpenChange }: { recId: string | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const canEdit = useCan("recommendations", "edit");
  const canApprove = useCan("recommendations", "approve");
  const rec = useRecommendation(recId);
  const r = rec.data;
  const plan = useItems(recId);
  const reviews = useReviews(recId, canEdit);
  const [decision, setDecision] = useState<RecDecision | null>(null);
  const [editing, setEditing] = useState(false);
  const open = r && (r.status === "in_review" || r.status === "draft") && !r.deleted_at;
  const n = (v: number) => format.number(v, { maximumFractionDigits: 2 });
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00`), { dateStyle: "medium" });

  return (
    <Sheet open={Boolean(recId)} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0">
        <SheetHeader className="border-b p-6">
          {r ? (
            <div className="space-y-3 pr-8">
              <div className="space-y-1">
                <SheetTitle className="font-mono text-lg">{r.rec_code}</SheetTitle>
                <SheetDescription>
                  {r.farmer_name} ({r.farmer_code}) - {r.farm_code} - {cropName(r.crop)}, {n(Number(r.area_ha))} ha
                </SheetDescription>
                <div className="flex flex-wrap gap-1.5">
                  {r.deleted_at ? <StatusBadge tone="danger">{t("common.archived")}</StatusBadge> : null}
                  <StatusBadge tone={recTone[r.status ?? "in_review"]}>{t(`recs.status.${(r.status ?? "in_review") as "in_review"}`)}</StatusBadge>
                  <StatusBadge tone={r.ai_status === "ok" ? "info" : "neutral"}>{t(`recs.ai.${r.ai_status as "ok"}`)}</StatusBadge>
                  <StatusBadge tone="neutral">{t(`language.${(r.language ?? "sw") as "sw"}`)}</StatusBadge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {open && canApprove ? (
                  <>
                    <Button size="sm" onClick={() => setDecision("approved")}>
                      <Check aria-hidden />
                      {t("recs.decisions.approved.action")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setDecision("rejected")}>
                      <X aria-hidden />
                      {t("recs.decisions.rejected.action")}
                    </Button>
                  </>
                ) : null}
                {open && canEdit ? (
                  <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden />
                    {t("common.edit")}
                  </Button>
                ) : null}
                {r.status === "rejected" && canApprove && !r.deleted_at ? (
                  <Button size="sm" variant="outline" onClick={() => setDecision("reopened")}>
                    <RotateCcw aria-hidden />
                    {t("recs.decisions.reopened.action")}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <SheetTitle className="sr-only">{t("recs.detailTitle")}</SheetTitle>
              <Skeleton className="h-12 w-64" />
            </>
          )}
        </SheetHeader>
        {r ? (
          <Tabs defaultValue="plan" key={r.id} className="min-h-0 flex-1 gap-0">
            <TabsList className="mx-6 mt-4">
              <TabsTrigger value="plan">{t("recs.tabs.plan")}</TabsTrigger>
              <TabsTrigger value="calendar">{t("recs.tabs.calendar")}</TabsTrigger>
              <TabsTrigger value="explanation">{t("recs.tabs.explanation")}</TabsTrigger>
              <TabsTrigger value="soil">{t("recs.tabs.soil")}</TabsTrigger>
              {canEdit ? <TabsTrigger value="reviews">{t("recs.tabs.reviews")}</TabsTrigger> : null}
            </TabsList>
            <ScrollArea className="min-h-0 flex-1">
              <TabsContent value="plan" className="space-y-4 px-6 py-4">
                {r.decision_note ? (
                  <Alert>
                    <AlertTitle>{t("recs.decisionNote")}</AlertTitle>
                    <AlertDescription>{r.decision_note}</AlertDescription>
                  </Alert>
                ) : null}
                {r.engine.warnings?.some((w) => w.code === "no_product" || w.code === "unmet" || w.code === "high") ? (
                  <Alert>
                    <TriangleAlert aria-hidden />
                    <AlertTitle>{t("recs.warningsTitle")}</AlertTitle>
                    <AlertDescription>
                      <ul className="list-disc pl-4">
                        {r.engine.warnings.map((w, i) =>
                          w.code === "no_product" ? (
                            <li key={i}>{t("recs.warnings.noProduct", { nutrient: t(`recs.nutrients.${w.nutrient}`) })}</li>
                          ) : w.code === "unmet" ? (
                            <li key={i}>{t("recs.warnings.unmet", { nutrient: t(`recs.nutrients.${w.nutrient}`), kg: n(w.kg_per_ha) })}</li>
                          ) : w.code === "high" ? (
                            <li key={i}>{t("recs.warnings.high", { parameter: t(`soil.params.${w.parameter}`) })}</li>
                          ) : null,
                        )}
                      </ul>
                    </AlertDescription>
                  </Alert>
                ) : null}
                {plan.data?.items.length ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("recs.fields.product")}</TableHead>
                          <TableHead>{t("recs.fields.when")}</TableHead>
                          <TableHead className="text-right">{t("recs.fields.perHa")}</TableHead>
                          <TableHead className="text-right">{t("recs.fields.total")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {plan.data.items.map((i) => (
                          <TableRow key={i.id}>
                            <TableCell>
                              <div className="font-medium">{i.product_name}</div>
                              <div className="text-xs text-muted-foreground">{i.method ? t(`recs.methods.${i.method as "side_dress"}`) : null}</div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {t(`products.stages.${i.stage as "planting"}`)}
                              <div className="text-xs text-muted-foreground">{t("recs.dayOffset", { days: i.day_offset })}</div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {n(i.rate_per_ha)} {i.unit}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {n(i.total_quantity)} {i.unit}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : plan.isPending ? (
                  <Skeleton className="h-40" />
                ) : (
                  <EmptyState icon={FileText} title={t("recs.noItems")} />
                )}
                {Object.keys(r.engine.needs ?? {}).length ? (
                  <p className="text-sm text-muted-foreground">
                    {t("recs.needs")}:{" "}
                    {Object.entries(r.engine.needs)
                      .map(([k, v]) => `${t(`recs.nutrients.${k as "n"}`)} ${n(v ?? 0)} kg/ha`)
                      .join(", ")}
                  </p>
                ) : null}
              </TabsContent>
              <TabsContent value="calendar" className="px-6 py-4">
                <ol className="relative space-y-4 border-l pl-6">
                  {(plan.data?.calendar ?? []).map((c) => (
                    <li key={c.id} className="relative">
                      <span aria-hidden className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-background bg-primary" />
                      <div className="text-sm font-medium tabular-nums">{day(c.due_on)}</div>
                      <p className="text-sm text-muted-foreground">{c.activity}</p>
                      {c.done_at ? <StatusBadge tone="success">{t("recs.done")}</StatusBadge> : null}
                    </li>
                  ))}
                </ol>
              </TabsContent>
              <TabsContent value="explanation" className="space-y-3 px-6 py-4">
                <p className="text-sm whitespace-pre-line">{r.explanation}</p>
                <p className="text-xs text-muted-foreground">{t(r.ai_status === "ok" ? "recs.explanationAi" : "recs.explanationTemplate")}</p>
              </TabsContent>
              <TabsContent value="soil" className="px-6 py-4">
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("soil.report.parameter")}</TableHead>
                        <TableHead className="text-right">{t("soil.report.value")}</TableHead>
                        <TableHead>{t("soil.report.class")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(r.engine.parameters ?? []).map((p) => (
                        <TableRow key={p.parameter}>
                          <TableCell>{t(`soil.params.${p.parameter}`)}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {p.value !== null ? n(p.value) : "-"} <span className="text-muted-foreground">{p.unit}</span>
                          </TableCell>
                          <TableCell>{p.soil_class ? <StatusBadge tone={classTone[p.soil_class]}>{t(`soil.class.${p.soil_class}`)}</StatusBadge> : "-"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{t("recs.soilSnapshot", { code: r.sample_code ?? "" })}</p>
              </TabsContent>
              {canEdit ? (
                <TabsContent value="reviews" className="space-y-4 px-6 py-4">
                  <ol className="space-y-3">
                    {(reviews.data ?? []).map((v) => (
                      <li key={v.id} className="rounded-lg border p-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={reviewTone[v.action] ?? "neutral"}>{t(`recs.reviewActions.${v.action as "edited"}`)}</StatusBadge>
                          <span className="text-xs text-muted-foreground tabular-nums">{format.dateTime(new Date(v.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
                        </div>
                        {v.note ? <p className="mt-1">{v.note}</p> : null}
                        {v.changes ? <p className="mt-1 text-xs text-muted-foreground">{t("recs.changedFields", { fields: Object.keys(v.changes as object).join(", ") })}</p> : null}
                      </li>
                    ))}
                  </ol>
                  <RecordHistory table="recommendations" recordId={r.id ?? ""} />
                </TabsContent>
              ) : null}
            </ScrollArea>
          </Tabs>
        ) : rec.isFetched && !r ? (
          <EmptyState icon={FileText} title={t("recs.notFound")} className="m-6" />
        ) : null}
        {r ? (
          <>
            <RecDecisionDialog rec={{ id: r.id ?? "", rec_code: r.rec_code ?? "" }} decision={decision} onOpenChange={(o) => !o && setDecision(null)} />
            <RecEditSheet
              rec={{ id: r.id ?? "", rec_code: r.rec_code ?? "", explanation: r.explanation, area_ha: Number(r.area_ha), planting_date: r.planting_date ?? "" }}
              items={plan.data?.items ?? []}
              open={editing}
              onOpenChange={setEditing}
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
