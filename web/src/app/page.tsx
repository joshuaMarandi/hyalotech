import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bug,
  CheckCircle2,
  ClipboardList,
  CloudOff,
  FileSpreadsheet,
  FlaskConical,
  Languages,
  ListChecks,
  Map,
  Shield,
  ShieldCheck,
  Store,
  Tractor,
  UserCog,
  Users,
  UserCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { BrandMark, FieldPattern } from "@/components/marketing/brand";
import { FarmStory } from "@/components/marketing/farm/farm-story";
import { DashboardPreview, PhonePreview } from "@/components/marketing/previews";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { getMaintenance } from "@/lib/maintenance";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: { absolute: "Hyalotech" } };

const FEATURES = [
  ["farmers", Users],
  ["farms", Map],
  ["surveys", ClipboardList],
  ["assignments", ListChecks],
  ["review", UserCheck],
  ["soil", FlaskConical],
  ["pests", Bug],
  ["exports", FileSpreadsheet],
] as const satisfies readonly (readonly [string, LucideIcon])[];

const ROADMAP = [
  ["finance", Wallet],
  ["marketplace", Store],
  ["knowledge", BookOpen],
  ["reports", BarChart3],
] as const satisfies readonly (readonly [string, LucideIcon])[];

const ROLES = [
  ["officers", Tractor],
  ["agronomists", FlaskConical],
  ["managers", BarChart3],
  ["admins", UserCog],
] as const satisfies readonly (readonly [string, LucideIcon])[];

export default async function LandingPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const maintenance = await getMaintenance();
  if (maintenance.enabled && !maintenance.exempt) return <MaintenanceScreen status={maintenance} retryHref="/" signedIn={signedIn} />;
  const primaryHref = signedIn ? "/dashboard" : "/login";
  const primaryLabel = signedIn ? t("landing.openDashboard") : t("auth.signIn");

  const highlights = [
    [CloudOff, t("landing.highlights.offline")],
    [Languages, t("landing.highlights.languages")],
    [Shield, t("landing.highlights.roles")],
    [ShieldCheck, t("landing.highlights.secure")],
  ] as const;

  return (
    <div className="min-h-screen bg-background">
      {/* Header: solid surface, no blur */}
      <header className="sticky top-0 z-40 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label={t("common.appName")}>
            <BrandMark name={t("common.appName")} />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label={t("common.appName")}>
            {(["features", "how", "mobile", "roles"] as const).map((k) => (
              <a key={k} href={`#${k}`} className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                {t(`landing.nav.${k}`)}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LanguageSwitcher />
            <Button asChild>
              <Link href={primaryHref}>{primaryLabel}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero and the 3D farm */}
        <FarmStory
          hero={
            <div className="space-y-5 lg:space-y-6">
              <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-brand-accent">
                <span className="size-1.5 rounded-full bg-brand-accent" />
                {t("auth.brandTagline")}
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-primary text-balance sm:text-5xl">{t("landing.hero.title")}</h1>
              <p className="max-w-xl leading-relaxed text-foreground/75 text-pretty lg:text-lg">{t("landing.hero.text")}</p>
              <div className="flex flex-wrap gap-3">
                <Button asChild className="h-11 px-5 text-base">
                  <Link href={primaryHref}>
                    {primaryLabel}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="h-11 bg-card px-5 text-base">
                  <a href="#features">{t("landing.hero.secondary")}</a>
                </Button>
              </div>
              <p className="hidden text-sm text-muted-foreground sm:block">{t("common.company")}</p>
            </div>
          }
          steps={[
            { title: t("landing.story.map.title"), text: t("landing.story.map.text") },
            { title: t("landing.story.soil.title"), text: t("landing.story.soil.text") },
            { title: t("landing.story.pests.title"), text: t("landing.story.pests.text") },
            {
              title: t("landing.story.decide.title"),
              text: t("landing.story.decide.text"),
              legend: [
                { label: t("landing.preview.approved"), className: "bg-success" },
                { label: t("landing.preview.waiting"), className: "bg-warning" },
                { label: t("landing.preview.correction"), className: "bg-destructive" },
              ],
            },
          ]}
          labels={{ pause: t("landing.story.pause"), play: t("landing.story.play") }}
        />

        {/* Highlights strip */}
        <section className="border-b bg-card">
          <ul className="mx-auto grid max-w-6xl grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-3 bg-card px-6 py-5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-brand-accent">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <span className="text-sm font-medium">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <SectionHeading eyebrow={t("landing.features.eyebrow")} title={t("landing.features.title")} text={t("landing.features.text")} />
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(([key, Icon]) => (
                <article key={key} className="rounded-xl border bg-card p-6 transition-colors hover:border-brand-accent/40">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 font-semibold text-primary">{t(`landing.features.${key}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`landing.features.${key}.text`)}</p>
                </article>
              ))}
            </div>

            <div className="mt-16">
              <h3 className="text-lg font-semibold text-primary">{t("landing.roadmap.title")}</h3>
              <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
                {ROADMAP.map(([key, Icon]) => (
                  <div key={key} className="flex gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card text-muted-foreground">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{t(`landing.roadmap.${key}.title`)}</p>
                        <Badge variant="outline" className="text-[11px] text-muted-foreground">
                          {t("landing.roadmap.badge")}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{t(`landing.roadmap.${key}.text`)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-16 border-y bg-card">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <SectionHeading title={t("landing.how.title")} text={t("landing.how.text")} />
            <ol className="mt-12 grid gap-8 md:grid-cols-3">
              {(["step1", "step2", "step3"] as const).map((step, i) => (
                <li key={step} className="relative">
                  <div className="flex items-center gap-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-accent text-sm font-semibold text-brand-accent-foreground tabular-nums">
                      {i + 1}
                    </span>
                    {i < 2 ? <span className="hidden h-px flex-1 bg-border md:block" aria-hidden /> : null}
                  </div>
                  <h3 className="mt-5 font-semibold text-primary">{t(`landing.how.${step}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`landing.how.${step}.text`)}</p>
                </li>
              ))}
            </ol>
            <div className="mx-auto mt-14 max-w-3xl">
              <DashboardPreview
                text={{
                  label: t("landing.preview.label"),
                  farmers: t("landing.preview.farmers"),
                  farms: t("landing.preview.farms"),
                  responses: t("landing.preview.responses"),
                  byRegion: t("landing.preview.byRegion"),
                  recent: t("landing.preview.recent"),
                  survey: t("landing.preview.survey"),
                  visit: t("landing.preview.visit"),
                  approved: t("landing.preview.approved"),
                  waiting: t("landing.preview.waiting"),
                  correction: t("landing.preview.correction"),
                }}
              />
            </div>
          </div>
        </section>

        {/* Mobile app */}
        <section id="mobile" className="scroll-mt-16">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <div className="space-y-6">
              <SectionHeading align="left" eyebrow={t("landing.mobile.eyebrow")} title={t("landing.mobile.title")} text={t("landing.mobile.text")} />
              <ul className="space-y-3">
                {(["point1", "point2", "point3", "point4"] as const).map((p) => (
                  <li key={p} className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                    <span className="text-sm">{t(`landing.mobile.${p}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative overflow-hidden rounded-2xl bg-primary px-6 py-12">
              <FieldPattern className="text-primary-foreground opacity-10" />
              <div className="relative">
                <PhonePreview
                  text={{
                    label: t("landing.phone.label"),
                    title: t("landing.phone.title"),
                    synced: t("landing.phone.synced"),
                    survey: t("landing.phone.survey"),
                    visit: t("landing.phone.visit"),
                    due: t("landing.phone.due"),
                    progress: t("landing.phone.progress"),
                    sync: t("landing.phone.sync"),
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="scroll-mt-16 border-t bg-card">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <SectionHeading title={t("landing.roles.title")} text={t("landing.roles.text")} />
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROLES.map(([key, Icon]) => (
                <article key={key} className="rounded-xl border bg-background p-6">
                  <Icon className="size-6 text-brand-accent" aria-hidden />
                  <h3 className="mt-4 font-semibold text-primary">{t(`landing.roles.${key}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`landing.roles.${key}.text`)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Call to action */}
        <section className="px-4 py-20 sm:px-6">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12">
            <FieldPattern className="text-primary-foreground opacity-[0.07]" />
            <div className="relative mx-auto max-w-xl space-y-4">
              <h2 className="text-3xl font-semibold tracking-tight text-balance">{t("landing.cta.title")}</h2>
              <p className="text-sidebar-muted-foreground">{t("landing.cta.text")}</p>
              <Button asChild className="h-11 bg-brand-accent px-6 text-base text-brand-accent-foreground hover:bg-brand-accent/90">
                <Link href={primaryHref}>
                  {primaryLabel}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <BrandMark name={t("common.appName")} className="text-base" />
          <p>
            {`© ${new Date().getFullYear()} ${t("common.company")}. `}
            {t("landing.footer.rights")}
          </p>
        </div>
      </footer>
    </div>
  );
}

function SectionHeading({ eyebrow, title, text, align = "center" }: { eyebrow?: string; title: string; text?: string; align?: "center" | "left" }) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-xl"}>
      {eyebrow ? <p className="text-sm font-semibold text-brand-accent">{eyebrow}</p> : null}
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-primary text-balance">{title}</h2>
      {text ? <p className="mt-4 text-base leading-relaxed text-muted-foreground text-pretty">{text}</p> : null}
    </div>
  );
}
