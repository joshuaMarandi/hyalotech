import Link from "next/link";
import { AlertTriangle, ArrowRight, Bug, CalendarDays, CheckCircle2, ClipboardCheck, Clock, FlaskConical, Map, Ruler, ShieldCheck, Tractor, TrendingUp, UserCheck, type LucideIcon } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageHeader } from "@/components/shared/page-header";
import { RankedBars, ShareDonut, Sparkline, TimeColumns, TrendArea } from "@/components/dashboard/charts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, scopeOf } from "@/lib/permissions";
import type { SessionUser } from "@/lib/auth";
import { cn } from "@/lib/utils";


/** Shape returned by public.dashboard_summary() (migration 0011). */
export type Summary = {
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

type QueueRow = { id: string | null; survey_title: string | null; survey_title_sw: string | null; farmer_name: string | null; region_name: string | null; submitted_by_name: string | null; submitted_at: string | null };
type OverdueRow = { id: string | null; kind: string | null; survey_title: string | null; survey_title_sw: string | null; officer_name: string | null; farmer_name: string | null; region_name: string | null; due_on: string | null };

/** The dashboard body, separate from data loading so it can be previewed. */
export async function DashboardView({
  user,
  s,
  queue,
  overdue,
}: {
  user: Pick<SessionUser, "permissions" | "email"> & { profile: { full_name: string } };
  s: Summary | null;
  queue: QueueRow[] | null | undefined;
  overdue: OverdueRow[] | null | undefined;
}) {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const locale = await getLocale();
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
  const title = (en: string | null, sw: string | null) => (locale === "sw" && sw ? sw : en) ?? "";

  const name = user.profile.full_name || user.email || "";
  const glance = tiles.filter((x) => x.show);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium tracking-tight text-muted-foreground sm:text-3xl">
            {t.rich("welcomeRich", { name: name.split(/\s+/)[0] || name, b: (chunks) => <span className="font-semibold text-figure">{chunks}</span> })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{regionWide ? t("description") : t("descriptionScoped")}</p>
        </div>
        <span className="glass inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs text-muted-foreground">
          <CalendarDays className="size-3.5" aria-hidden />
          {format.dateTime(new Date(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </span>
      </header>

      {/* Headline figures: the farmer total as the hero tile, the rest at a glance. */}
      {show.farmers || glance.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {show.farmers ? (
            <Card className={cn("glass-glow", glance.length > 0 ? "lg:col-span-4" : "lg:col-span-12")}>
              <CardHeader>
                <CardDescription>{t("hero.title")}</CardDescription>
                <CardAction>
                  <Link
                    href="/farmers"
                    aria-label={t("viewAll")}
                    className="flex size-9 items-center justify-center rounded-full border text-muted-foreground transition-colors hover:text-figure"
                  >
                    <ArrowRight className="size-4 -rotate-45" aria-hidden />
                  </Link>
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-4xl font-semibold tracking-tight text-figure tabular-nums sm:text-5xl">{n(s.farmers.total)}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant="outline" className="gap-1 border-success/40 bg-success/10 text-success">
                    <TrendingUp className="size-3" aria-hidden />
                    {`+${n(s.farmers.last_30_days)}`}
                  </Badge>
                  {t("hero.last30")}
                </p>
                <Sparkline values={s.farmers.by_month.map((m) => m.count)} />
              </CardContent>
            </Card>
          ) : null}
          {glance.length > 0 ? (
            <Card className={show.farmers ? "lg:col-span-8" : "lg:col-span-12"}>
              <CardHeader>
                <CardTitle>{t("glance")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                  {glance.map((x) => (
                    <Link
                      key={x.label}
                      href={x.href as never}
                      className={cn(
                        "group flex flex-col rounded-xl border bg-muted/40 p-3 transition-colors hover:border-brand-accent/50 hover:bg-muted",
                        x.tone === "warning" && "border-warning/40",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-full bg-brand-accent/15 text-brand-accent",
                          x.tone === "warning" && "bg-warning/15 text-warning",
                        )}
                      >
                        <x.icon className="size-4" aria-hidden />
                      </span>
                      <span className="mt-3 text-xs text-muted-foreground">{x.label}</span>
                      <span className="text-xl font-semibold tracking-tight text-figure tabular-nums">{x.value}</span>
                      <span className="mt-1 text-xs text-muted-foreground">{x.note}</span>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {show.farmers ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{t("charts.registrations")}</CardTitle>
              <CardDescription>{t("charts.registrationsNote")}</CardDescription>
            </CardHeader>
            <CardContent>
              <TrendArea data={s.farmers.by_month.map((m) => ({ key: m.month, count: m.count }))} countLabel="farmers" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("charts.gender")}</CardTitle>
              <CardDescription>{t("charts.genderNote")}</CardDescription>
            </CardHeader>
            <CardContent>
              <ShareDonut
                total={s.farmers.total}
                totalLabel={t("hero.title")}
                items={[
                  { label: t("gender.female"), value: s.farmers.female, color: "var(--chart-1)" },
                  { label: t("gender.male"), value: s.farmers.male, color: "var(--chart-2)" },
                  { label: t("gender.unknown"), value: s.farmers.gender_unknown, color: "var(--muted-foreground)" },
                ]}
              />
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
                {queue?.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("queue.survey")}</TableHead>
                        <TableHead className="hidden sm:table-cell">{t("queue.farmer")}</TableHead>
                        <TableHead className="text-right">{t("queue.sent")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {queue.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="max-w-48">
                            <p className="truncate font-medium">{title(r.survey_title, r.survey_title_sw)}</p>
                            <p className="truncate text-xs text-muted-foreground">{[r.region_name, r.submitted_by_name].filter(Boolean).join("  |  ")}</p>
                          </TableCell>
                          <TableCell className="hidden max-w-40 truncate sm:table-cell">{r.farmer_name}</TableCell>
                          <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground">
                            {r.submitted_at ? format.relativeTime(new Date(r.submitted_at), new Date()) : ""}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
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
                {overdue?.length ? (
                  <ul className="divide-y">
                    {overdue.map((a) => (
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
    <div className="flex items-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
      <Icon className="size-4 text-success" aria-hidden />
      {text}
    </div>
  );
}
