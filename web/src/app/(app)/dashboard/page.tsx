import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Bug, CheckCircle2, ClipboardCheck, Clock, FlaskConical, Map, Ruler, ShieldCheck, Tractor, UserCheck, Users, type LucideIcon } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageHeader } from "@/components/shared/page-header";
import { RankedBars, TimeColumns } from "@/components/dashboard/charts";
import { requireUser } from "@/lib/auth";
import { can, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

/** Shape returned by public.dashboard_summary() (migration 0011). */
type Summary = {
  farmers: {
    total: number;
    active: number;
    last_30_days: number;
    female: number;
    male: number;
    gender_unknown: number;
    by_region: { name: string; count: number }[];
    by_month: { month: string; count: number }[];
  };
  farms: { total: number; mapped: number; area_ha: number; by_crop: { code: string; name_en: string; name_sw: string; count: number; area_ha: number }[] };
  officers: { active: number };
  responses: { total: number; pending: number; valid: number; needs_correction: number; last_7_days: number; by_day: { day: string; count: number }[] };
  assignments: { open: number; overdue: number; completed: number };
  surveys: { published: number };
  soil: { total: number; collected: number; in_lab: number; awaiting_approval: number; approved: number; by_status: { status: string; count: number }[] };
  recommendations: { in_review: number; approved: number };
  scans: { needs_review: number; last_30_days: number };
};

export default async function DashboardPage() {
  const user = await requireUser();
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const locale = await getLocale();
  const supabase = await createClient();
  const perms = user.permissions;
  const show = {
    farmers: can(perms, "farmers", "view"),
    farms: can(perms, "farms", "view"),
    officers: can(perms, "field_officers", "view"),
    responses: can(perms, "survey_responses", "view"),
    assignments: can(perms, "survey_assignments", "view"),
    soil: can(perms, "soil_samples", "view"),
    results: can(perms, "soil_results", "view"),
    recs: can(perms, "recommendations", "view"),
    scans: can(perms, "pest_scans", "view"),
  };

  const [summaryRes, queueRes, overdueRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    show.responses
      ? supabase
          .from("survey_responses_list")
          .select("id, survey_title, survey_title_sw, farmer_name, region_name, submitted_by_name, submitted_at")
          .eq("validation_status", "pending")
          .is("deleted_at", null)
          .order("submitted_at", { ascending: true })
          .limit(5)
      : null,
    show.assignments
      ? supabase
          .from("survey_assignments_list")
          .select("id, kind, survey_title, survey_title_sw, officer_name, farmer_name, region_name, due_on")
          .eq("overdue", true)
          .order("due_on", { ascending: true })
          .limit(5)
      : null,
  ]);

  const s = summaryRes.data as Summary | null;
  const n = (v: number) => format.number(v);
  const regionWide = scopeOf(perms, "farmers", "view") === "all";

  if (!s) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("welcome", { name: user.profile.full_name || user.email || "" })} />
        <Alert variant="destructive">
          <AlertDescription>{t("loadError")}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const tiles: { show: boolean; label: string; value: string; note: string; icon: LucideIcon; href: string; tone?: "warning" }[] = [
    { show: show.farmers, label: t("tiles.farmers"), value: n(s.farmers.total), note: t("tiles.farmersNote", { count: s.farmers.last_30_days }), icon: Users, href: "/farmers" },
    { show: show.farms, label: t("tiles.farms"), value: n(s.farms.total), note: t("tiles.farmsNote", { count: s.farms.mapped }), icon: Tractor, href: "/farms" },
    { show: show.farms, label: t("tiles.area"), value: format.number(s.farms.area_ha, { maximumFractionDigits: 1 }), note: t("tiles.areaNote"), icon: Ruler, href: "/farm-map" },
    { show: show.officers, label: t("tiles.officers"), value: n(s.officers.active), note: t("tiles.officersNote", { count: s.assignments.open }), icon: UserCheck, href: "/admin/field-officers" },
    { show: show.responses, label: t("tiles.responses"), value: n(s.responses.total), note: t("tiles.responsesNote", { count: s.responses.last_7_days }), icon: ClipboardCheck, href: "/surveys/responses" },
    {
      show: show.responses,
      label: t("tiles.pending"),
      value: n(s.responses.pending),
      note: t("tiles.pendingNote", { count: s.responses.needs_correction }),
      icon: Clock,
      href: "/surveys/responses?status=pending",
      tone: s.responses.pending > 0 ? "warning" : undefined,
    },
  ];
  const genderTotal = s.farmers.total;
  const pct = (v: number) => (genderTotal ? Math.round((v / genderTotal) * 100) : 0);
  const title = (en: string | null, sw: string | null) => (locale === "sw" && sw ? sw : en) ?? "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("welcome", { name: user.profile.full_name || user.email || "" })}
        description={regionWide ? t("description") : t("descriptionScoped")}
      />

      {/* Headline figures */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles
          .filter((x) => x.show)
          .map((x) => (
            <Link key={x.label} href={x.href as never} className="group rounded-xl border bg-card p-4 transition-colors hover:border-brand-accent/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">{x.label}</span>
                <x.icon className={cn("size-4 text-muted-foreground", x.tone === "warning" && "text-warning")} aria-hidden />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-primary tabular-nums">{x.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{x.note}</p>
            </Link>
          ))}
      </div>

      {show.farmers ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{t("charts.registrations")}</CardTitle>
              <CardDescription>{t("charts.registrationsNote")}</CardDescription>
            </CardHeader>
            <CardContent>
              <TimeColumns data={s.farmers.by_month.map((m) => ({ key: m.month, count: m.count }))} unit="month" countLabel="farmers" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("charts.gender")}</CardTitle>
              <CardDescription>{t("charts.genderNote")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {(
                [
                  ["female", s.farmers.female, "bg-chart-1"],
                  ["male", s.farmers.male, "bg-chart-2"],
                  ["unknown", s.farmers.gender_unknown, "bg-muted-foreground"],
                ] as const
              ).map(([key, value, color]) => (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{t(`gender.${key}`)}</span>
                    <span className="tabular-nums">
                      <span className="font-semibold">{n(value)}</span>
                      <span className="ml-1.5 text-muted-foreground">{`${pct(value)}%`}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div className={cn("h-2 rounded-full", color)} style={{ width: `${pct(value)}%` }} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {show.farmers || show.farms ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {show.farmers ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("charts.byRegion")}</CardTitle>
                <CardAction>
                  <Link href="/farmers" className="text-sm text-brand-accent hover:underline">
                    {t("viewAll")}
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent>
                <RankedBars data={s.farmers.by_region.map((r) => ({ label: r.name, count: r.count }))} countLabel="farmers" />
              </CardContent>
            </Card>
          ) : null}
          {show.farms ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("charts.byCrop")}</CardTitle>
                <CardAction>
                  <Link href="/farms" className="text-sm text-brand-accent hover:underline">
                    {t("viewAll")}
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent>
                <RankedBars data={s.farms.by_crop.map((c) => ({ label: locale === "sw" ? c.name_sw : c.name_en, count: c.count }))} countLabel="farms" />
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {show.responses ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{t("charts.responses")}</CardTitle>
              <CardDescription>{t("charts.responsesNote")}</CardDescription>
            </CardHeader>
            <CardContent>
              <TimeColumns data={s.responses.by_day.map((d) => ({ key: d.day, count: d.count }))} unit="day" countLabel="responses" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("charts.review")}</CardTitle>
              <CardDescription>{t("charts.reviewNote", { count: s.surveys.published })}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {(
                [
                  ["pending", s.responses.pending, Clock, "text-warning"],
                  ["valid", s.responses.valid, CheckCircle2, "text-success"],
                  ["needs_correction", s.responses.needs_correction, AlertTriangle, "text-destructive"],
                ] as const
              ).map(([key, value, Icon, color]) => (
                <Link
                  key={key}
                  href={`/surveys/responses?status=${key}` as never}
                  className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted"
                >
                  <Icon className={cn("size-5 shrink-0", color)} aria-hidden />
                  <span className="flex-1 text-sm">{t(`review.${key}`)}</span>
                  <span className="text-lg font-semibold tabular-nums">{n(value)}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {show.soil || show.recs || show.scans ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {show.soil ? (
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t("charts.samples")}</CardTitle>
                <CardDescription>{t("charts.samplesNote", { count: s.soil.total })}</CardDescription>
                <CardAction>
                  <Link href="/soil/samples" className="inline-flex items-center gap-1 text-sm text-brand-accent hover:underline">
                    {t("viewAll")}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent>
                {s.soil.total === 0 ? (
                  <QuietNote icon={FlaskConical} text={t("chartEmpty")} />
                ) : (
                  // Stages in workflow order, one hue; each bar is labelled with its count.
                  <ul className="space-y-2.5">
                    {s.soil.by_status.map((b) => {
                      const max = Math.max(...s.soil.by_status.map((x) => x.count), 1);
                      return (
                        <li key={b.status} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-3 text-sm">
                          <span className="truncate text-muted-foreground">{t(`stages.${b.status as "collected"}`)}</span>
                          <div className="h-2.5 rounded-full bg-muted">
                            {b.count > 0 ? <div className="h-2.5 rounded-full bg-chart-1" style={{ width: `${Math.max((b.count / max) * 100, 2)}%` }} /> : null}
                          </div>
                          <span className="text-right font-semibold tabular-nums">{n(b.count)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
          <Card className={show.soil ? undefined : "lg:col-span-3"}>
            <CardHeader>
              <CardTitle>{t("attention.title")}</CardTitle>
              <CardDescription>{t("attention.note")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {(
                [
                  [show.results, "results", s.soil.awaiting_approval, FlaskConical, "/soil/results"],
                  [show.recs, "plans", s.recommendations.in_review, ShieldCheck, "/recommendations?status=in_review"],
                  [show.scans, "scans", s.scans.needs_review, Bug, "/crop-protection/scans?status=needs_review"],
                ] as const
              )
                .filter(([visible]) => visible)
                .map(([, key, value, Icon, href]) => (
                  <Link key={key} href={href as never} className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted">
                    <Icon className={cn("size-5 shrink-0", value > 0 ? "text-warning" : "text-muted-foreground")} aria-hidden />
                    <span className="flex-1 text-sm">{t(`attention.${key}`)}</span>
                    <span className="text-lg font-semibold tabular-nums">{n(value)}</span>
                  </Link>
                ))}
              {show.recs || show.scans ? (
                <p className="text-xs text-muted-foreground">
                  {[
                    show.recs ? t("attention.approvedPlans", { count: s.recommendations.approved }) : null,
                    show.scans ? t("attention.recentScans", { count: s.scans.last_30_days }) : null,
                  ]
                    .filter(Boolean)
                    .join("  |  ")}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {show.responses || show.assignments ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {show.responses ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("queue.title")}</CardTitle>
                <CardDescription>{t("queue.note")}</CardDescription>
                <CardAction>
                  <Link href="/surveys/responses?status=pending" className="inline-flex items-center gap-1 text-sm text-brand-accent hover:underline">
                    {t("viewAll")}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent>
                {queueRes?.data?.length ? (
                  <ul className="divide-y">
                    {queueRes.data.map((r) => (
                      <li key={r.id} className="flex items-center gap-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{title(r.survey_title, r.survey_title_sw)}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[r.farmer_name, r.region_name, r.submitted_by_name].filter(Boolean).join("  |  ")}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {r.submitted_at ? format.relativeTime(new Date(r.submitted_at)) : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <QuietNote icon={CheckCircle2} text={t("queue.empty")} />
                )}
              </CardContent>
            </Card>
          ) : null}
          {show.assignments ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("overdue.title")}</CardTitle>
                <CardDescription>{t("overdue.note", { open: s.assignments.open, completed: s.assignments.completed })}</CardDescription>
                <CardAction>
                  <Link href="/surveys/assignments" className="inline-flex items-center gap-1 text-sm text-brand-accent hover:underline">
                    {t("viewAll")}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent>
                {overdueRes?.data?.length ? (
                  <ul className="divide-y">
                    {overdueRes.data.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {a.kind === "visit" ? t("overdue.visit", { farmer: a.farmer_name ?? "" }) : title(a.survey_title, a.survey_title_sw)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{[a.officer_name, a.region_name].filter(Boolean).join("  |  ")}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0 border-warning/50 text-warning">
                          {a.due_on ? format.dateTime(new Date(`${a.due_on}T12:00:00`), { day: "numeric", month: "short" }) : ""}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <QuietNote icon={CheckCircle2} text={t("overdue.empty")} />
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {/* Shown until the first records exist, so the page explains itself. */}
      {s.farmers.total === 0 && s.farms.total === 0 ? (
        <Alert>
          <Map aria-hidden />
          <AlertDescription>{t("emptyDescription")}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

function QuietNote({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      <Icon className="size-4 text-success" aria-hidden />
      {text}
    </div>
  );
}
