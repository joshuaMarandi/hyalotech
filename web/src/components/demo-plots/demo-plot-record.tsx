"use client";

import { useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, CircleAlert, CircleCheck, Pencil, Printer, Send, X } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RecordFormDialog } from "@/components/shared/crud/record-form-dialog";
import type { Translate } from "@/components/shared/crud/crud-page";
import { RecordTitle } from "@/components/layout/page-context";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan, useSession } from "@/components/providers/session-provider";
import { useDay } from "@/components/finance/shared";
import type { DemoPlotRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { Item } from "./plot-section";
import { useRegistrationForm } from "./registration";
import { ReviewDialog, ReviewHistory, type ReviewStage } from "./review";
import { PhotosSection } from "./photos";
import {
  ApplicationsSection,
  BaselineSection,
  BlocksSection,
  ExpensesSection,
  FieldDaySection,
  HarvestSection,
  LogSection,
  PlantingSection,
  ResultsSection,
  VisitsSection,
} from "./sections";
import { demoStatusTone } from "./shared";
import { AreaValue } from "@/components/shared/area-value";
import dynamic from "next/dynamic";
import { isPolygon } from "@/lib/geo";
import { NdviSummary } from "@/components/map/ndvi-summary";

const db = () => createClient() as unknown as SupabaseClient;
const FarmPreviewMap = dynamic(() => import("@/components/map/farm-preview-map").then((m) => m.FarmPreviewMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const CHECKLIST = ["registration", "consent_photos", "approved_first", "blocks", "baseline", "land_planting", "care_monitoring", "expenses", "harvest", "field_day", "final_review"] as const;

/** One demo plot: the whole Demonstration Plot Form (sections A to M), its workflow and its checklist. */
export function DemoPlotRecord({ id }: { id: string }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const day = useDay();
  const sw = useLocale() === "sw";
  const queryClient = useQueryClient();
  const { userId } = useSession();
  const canEditModule = useCan("demo_plots", "edit");
  const approver = useCan("demo_plots", "approve");
  const form = useRegistrationForm();
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<{ stage: ReviewStage; decision: "approved" | "returned" } | null>(null);
  const [submit, setSubmit] = useState<ReviewStage | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const query = useQuery({
    queryKey: ["demo-plot", id],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plots_list").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as DemoPlotRow | null;
    },
  });
  const checklist = useQuery({
    queryKey: ["demo-plot", id, "checklist"],
    queryFn: async () => {
      const { data, error } = await db().rpc("demo_plot_checklist", { p_plot: id });
      if (error) throw error;
      return (data ?? {}) as Record<string, boolean | number>;
    },
  });

  if (query.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="ml-auto h-9 w-60" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (query.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{query.error.message}</p>;
  const p = query.data;
  if (!p || p.deleted_at) return <p className="text-sm text-muted-foreground">{t("demo.notFound")}</p>;

  const status = p.status ?? "draft";
  const draft = status === "draft";
  const closed = status === "closed";
  // The database decides; these only hide buttons that would be refused.
  const mine = approver || userId === p.officer_id || userId === p.created_by;
  const editable = canEditModule && mine && !closed;
  const active = editable && !draft;
  const props = { plot: p, editable, active, approver };

  const saveRegistration = async (values: Record<string, unknown>): Promise<string | void> => {
    const { error } = await db().from("demo_plots").update(form.toRow(values as never)).eq("id", id);
    if (error) return error.message;
    toast.success(t("demo.updated"));
    await queryClient.invalidateQueries({ queryKey: ["demo-plot", id] });
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const doSubmit = async () => {
    if (!submit) return;
    setSubmitting(true);
    const { error } = await db().rpc(submit === "registration" ? "submit_demo_registration" : "submit_demo_results", { p_plot: id });
    setSubmitting(false);
    if (error) return void toast.error(error.message);
    toast.success(t(`demo.submitted.${submit}`));
    setSubmit(null);
    await queryClient.invalidateQueries({ queryKey: ["demo-plot", id] });
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const awaitingReg = Boolean(p.awaiting_registration_review);
  const awaitingRes = Boolean(p.awaiting_results_review);
  const location = [p.village, p.ward, p.district_name, p.region_name].filter(Boolean).join(", ");
  const host = p.site_owner === "institution" ? p.institution_name : p.site_owner === "company" ? t("demo.options.siteOwner.company") : p.host_farmer_name;

  return (
    <>
      <RecordTitle name={p.plot_code ?? p.name ?? ""} />
      <PageHeader
        title={`${p.plot_code} · ${p.name}`}
        actions={
          <>
            {draft && editable && !awaitingReg ? (
              <Button onClick={() => setSubmit("registration")}>
                <Send aria-hidden />
                {t("demo.actions.submitRegistration")}
              </Button>
            ) : null}
            {approver && awaitingReg ? (
              <>
                <Button onClick={() => setReview({ stage: "registration", decision: "approved" })}>
                  <Check aria-hidden />
                  {t("demo.actions.approve")}
                </Button>
                <Button variant="outline" onClick={() => setReview({ stage: "registration", decision: "returned" })}>
                  <X aria-hidden />
                  {t("demo.actions.return")}
                </Button>
              </>
            ) : null}
            {status === "harvested" && editable && !awaitingRes ? (
              <Button onClick={() => setSubmit("results")}>
                <Send aria-hidden />
                {t("demo.actions.submitResults")}
              </Button>
            ) : null}
            {approver && awaitingRes ? (
              <>
                <Button onClick={() => setReview({ stage: "results", decision: "approved" })}>
                  <Check aria-hidden />
                  {t("demo.actions.approveResults")}
                </Button>
                <Button variant="outline" onClick={() => setReview({ stage: "results", decision: "returned" })}>
                  <X aria-hidden />
                  {t("demo.actions.return")}
                </Button>
              </>
            ) : null}
            {editable && (draft || approver) ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                {t("common.edit")}
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <Link href={`/print/demo-plot/${id}`} target="_blank">
                <Printer aria-hidden />
                {t("demo.actions.print")}
              </Link>
            </Button>
          </>
        }
      />

      {awaitingReg || awaitingRes ? (
        <p className="rounded-lg bg-warning-bg p-3 text-sm text-warning">{t(awaitingReg ? "demo.awaiting.registration" : "demo.awaiting.results")}</p>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle>{t("demo.sections.registration")}</CardTitle>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{p.plot_code}</p>
          </div>
          <StatusBadge tone={demoStatusTone[status] ?? "neutral"}>{t(`demo.options.status.${status}`)}</StatusBadge>
        </CardHeader>
        <CardContent className="space-y-6">
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Item label={t("demo.fields.crop")}>{[(sw ? p.crop_name_sw : p.crop_name_en) ?? p.crop, p.variety].filter(Boolean).join(" · ")}</Item>
            <Item label={t("demo.fields.season")}>{p.season}</Item>
            <Item label={t("demo.fields.products")}>
              {[...(p.products ?? []).filter((x) => x !== "other").map((x) => t(`demo.options.products.${x}`)), p.products_other].filter(Boolean).join(", ")}
            </Item>
            <Item label={t("demo.fields.officer")}>{p.officer_name}</Item>
            <Item label={t("demo.fields.siteOwner")}>{p.site_owner ? t(`demo.options.siteOwner.${p.site_owner}`) : null}</Item>
            <Item label={t("demo.fields.host")}>{host}</Item>
            <Item label={t("demo.fields.location")}>{location}</Item>
            <Item label="GPS">
              {p.lat !== null && p.lng !== null ? `${p.lat}, ${p.lng}${p.gps_accuracy_m !== null ? ` (±${format.number(Number(p.gps_accuracy_m))} m)` : ""}` : null}
            </Item>
            <Item label={t("demo.fields.altitude")}>
              {p.altitude_m !== null
                ? `${format.number(Number(p.altitude_m))} m${p.altitude_source ? ` (${t(p.altitude_source === "gps" ? "map.mapping.fromGps" : "map.mapping.fromModel")})` : ""}`
                : null}
            </Item>
            <Item label={t("demo.fields.area")}>{p.area_m2 ? <AreaValue m2={Number(p.area_m2)} /> : null}</Item>
            {!p.boundary && p.boundary_ref ? <Item label={t("demo.fields.boundary")}>{p.boundary_ref}</Item> : null}
            <Item label={t("demo.fields.consent")}>{p.consent_type ? t(`demo.options.consent.${p.consent_type}`) : null}</Item>
            <Item label={t("demo.fields.planned")}>{[day(p.planned_planting_on), day(p.planned_harvest_on)].filter(Boolean).join(" - ")}</Item>
            <Item label={t("demo.fields.objective")} wide>
              {p.objective}
            </Item>
          </dl>
          {isPolygon(p.boundary) || (p.lat !== null && p.lng !== null) ? (
            <div className="h-64">
              <FarmPreviewMap boundary={isPolygon(p.boundary) ? p.boundary : null} lat={p.lat === null ? null : Number(p.lat)} lng={p.lng === null ? null : Number(p.lng)} />
            </div>
          ) : null}
          <div className="border-t pt-4">
            <h3 className="mb-3 text-sm font-medium">{t("demo.sections.details")}</h3>
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Item label={t("demo.fields.audience")}>{(p.target_audience ?? []).map((x) => t(`demo.options.audience.${x}`)).join(", ")}</Item>
              <Item label={t("demo.fields.visitors")}>{p.expected_visitors}</Item>
              <Item label={t("demo.fields.roadDistance")}>{p.road_distance_m ? `${p.road_distance_m} m` : null}</Item>
              <Item label={t("demo.fields.signboard")}>{p.signboard === null ? null : p.signboard ? t("common.yes") : t("common.no")}</Item>
              <Item label={t("demo.fields.plannedFieldDay")}>{day(p.planned_field_day_on)}</Item>
              <Item label={t("demo.fields.partners")}>
                {[...(p.partners ?? []).filter((x) => x !== "other").map((x) => t(`demo.options.partners.${x}`)), p.partner_other].filter(Boolean).join(", ")}
              </Item>
              <Item label={t("demo.fields.linkedTrial")}>{p.linked_trial}</Item>
              <Item label={t("demo.fields.water")}>{p.water_source ? t(`demo.options.water.${p.water_source}`) : null}</Item>
            </dl>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="blocks">
        <div className="overflow-x-auto">
          <TabsList>
            <TabsTrigger value="blocks">{t("demo.tabs.blocks")}</TabsTrigger>
            <TabsTrigger value="baseline">{t("demo.tabs.baseline")}</TabsTrigger>
            <TabsTrigger value="field">{t("demo.tabs.field")}</TabsTrigger>
            <TabsTrigger value="applications">{t("demo.tabs.applications")}</TabsTrigger>
            <TabsTrigger value="visits">{t("demo.tabs.visits")}</TabsTrigger>
            <TabsTrigger value="money">{t("demo.tabs.money")}</TabsTrigger>
            <TabsTrigger value="harvest">{t("demo.tabs.harvest")}</TabsTrigger>
            <TabsTrigger value="fieldDay">{t("demo.tabs.fieldDay")}</TabsTrigger>
            <TabsTrigger value="results">{t("demo.tabs.results")}</TabsTrigger>
            <TabsTrigger value="health">{t("demo.tabs.health")}</TabsTrigger>
            <TabsTrigger value="photos">{t("demo.tabs.photos")}</TabsTrigger>
            <TabsTrigger value="review">{t("demo.tabs.review")}</TabsTrigger>
          </TabsList>
        </div>
        {draft ? <p className="mt-4 text-sm text-muted-foreground">{t("demo.hints.afterApproval")}</p> : null}
        <TabsContent value="blocks" className="mt-4">
          <BlocksSection {...props} />
        </TabsContent>
        <TabsContent value="baseline" className="mt-4">
          <BaselineSection {...props} />
        </TabsContent>
        <TabsContent value="field" className="mt-4 space-y-6">
          <LogSection {...props} kind="land_preparation" />
          <PlantingSection {...props} />
          <LogSection {...props} kind="crop_care" />
        </TabsContent>
        <TabsContent value="applications" className="mt-4">
          <ApplicationsSection {...props} />
        </TabsContent>
        <TabsContent value="visits" className="mt-4">
          <VisitsSection {...props} />
        </TabsContent>
        <TabsContent value="money" className="mt-4">
          <ExpensesSection {...props} />
        </TabsContent>
        <TabsContent value="harvest" className="mt-4">
          <HarvestSection {...props} />
        </TabsContent>
        <TabsContent value="fieldDay" className="mt-4">
          <FieldDaySection {...props} />
        </TabsContent>
        <TabsContent value="results" className="mt-4">
          <ResultsSection {...props} />
        </TabsContent>
        <TabsContent value="health" className="mt-4">
          <NdviSummary kind="demo_plot" id={id} blockTypeLabel={(bt) => t(`demo.blockTypes.${bt}.label`)} />
        </TabsContent>
        <TabsContent value="photos" className="mt-4 space-y-6">
          <PhotosSection plotId={id} status={status} canEdit={editable} />
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("demo.sections.checklist")}</CardTitle>
            </CardHeader>
            <CardContent>
              {checklist.isPending ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {CHECKLIST.map((k) => {
                    const ok = Boolean(checklist.data?.[k]);
                    return (
                      <li key={k} className="flex items-start gap-2 text-sm">
                        {ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                        <span className={ok ? undefined : "text-muted-foreground"}>
                          {t(`demo.checklist.${k}`)}
                          <span className="sr-only"> {ok ? t("demo.checklist.done") : t("demo.checklist.missing")}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {Number(checklist.data?.visit_photos_missing ?? 0) > 0 ? (
                <p className="mt-3 text-sm text-warning">{t("demo.checklist.visitPhotosMissing", { count: Number(checklist.data?.visit_photos_missing) })}</p>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="review" className="mt-4">
          <ReviewHistory plotId={id} />
        </TabsContent>
      </Tabs>

      <RecordHistory table="demo_plots" recordId={id} />

      <RecordFormDialog
        open={editing}
        onOpenChange={setEditing}
        title={t("demo.editTitle")}
        description={t("demo.formDescription")}
        fields={form.fields}
        schema={form.schema}
        defaults={form.toValues(p)}
        editing
        onSave={saveRegistration}
        wide
      />
      {review ? (
        <ReviewDialog key={`${review.stage}-${review.decision}`} plotId={id} stage={review.stage} decision={review.decision} open onOpenChange={(o) => !o && setReview(null)} />
      ) : null}
      <ConfirmDialog
        open={submit !== null}
        onOpenChange={(o) => !o && setSubmit(null)}
        title={t(`demo.submit.${submit ?? "registration"}.title`)}
        description={t(`demo.submit.${submit ?? "registration"}.text`)}
        confirmLabel={t(`demo.submit.${submit ?? "registration"}.confirm`)}
        destructive={false}
        pending={submitting}
        onConfirm={() => void doSubmit()}
      />
    </>
  );
}
