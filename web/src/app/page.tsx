import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bug,
  ClipboardList,
  CloudOff,
  FileSpreadsheet,
  FlaskConical,
  Languages,
  ListChecks,
  Map,
  Shield,
  ShieldCheck,
  Users,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { BrandMark } from "@/components/marketing/brand";
import { FarmStory } from "@/components/marketing/farm/farm-story";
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

  const maize = t("landing.story.maize");

  return (
    <div className="min-h-screen bg-background">
      {/* Header: solid surface, no blur */}
      <header className="sticky top-0 z-40 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label={t("common.appName")}>
            <BrandMark name={t("common.appName")} />
          </Link>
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
            <div className="space-y-4">
              <p className="inline-flex items-center gap-2 text-xs font-medium text-brand-accent">
                <span className="size-1.5 rounded-full bg-brand-accent" />
                {t("auth.brandTagline")}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-primary text-balance sm:text-4xl">{t("landing.hero.title")}</h1>
              <p className="max-w-xl text-sm leading-relaxed text-foreground/75 text-pretty lg:text-base">{t("landing.hero.text")}</p>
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
            </div>
          }
          // Invented examples, not real records.
          steps={[
            {
              title: t("landing.story.map.title"),
              text: t("landing.story.map.text"),
              example: {
                caption: t("landing.story.map.example"),
                rows: [
                  [t("farms.fields.farmId"), "HF-P-000124"],
                  [t("farms.fields.crop"), maize],
                  [t("farms.fields.mappedHa"), "0.84"],
                  [t("geo.region"), "Morogoro"],
                  [t("farms.fields.gps"), "-6.8241, 37.6633"],
                ],
              },
              tags: [{ anchor: "area", text: "0.84 ha", tone: "blue" }],
            },
            {
              title: t("landing.story.soil.title"),
              text: t("landing.story.soil.text"),
              example: {
                caption: t("landing.story.soil.example"),
                head: [t("landing.story.measure"), t("landing.story.result"), t("landing.story.level")],
                rows: [
                  [{ text: t("soil.params.nitrogen"), chip: "N", tone: "blue" }, "0.12 %", { text: t("soil.class.low"), tone: "warning" }],
                  [{ text: t("soil.params.phosphorus"), chip: "P", tone: "success" }, "9.5 mg/kg", { text: t("soil.class.low"), tone: "warning" }],
                  [{ text: t("soil.params.potassium"), chip: "K", tone: "brown" }, "0.62 cmol/kg", { text: t("soil.class.optimal"), tone: "success" }],
                ],
              },
              tags: [
                { anchor: "n", chip: "N", text: "0.12 %", tone: "blue" },
                { anchor: "p", chip: "P", text: "9.5 mg/kg", tone: "success" },
                { anchor: "k", chip: "K", text: "0.62 cmol/kg", tone: "brown" },
              ],
            },
            {
              title: t("landing.story.pests.title"),
              text: t("landing.story.pests.text"),
              example: {
                caption: t("landing.story.pests.example"),
                rows: [
                  [t("farms.fields.farmId"), "HF-P-000124"],
                  [t("farms.fields.crop"), maize],
                  [t("scans.fields.diagnosis"), t("landing.story.pests.armyworm")],
                  [t("scans.fields.confidence"), "87%"],
                  [t("scans.fields.status"), { text: t("scans.statuses.confirmed"), tone: "success" }],
                ],
              },
              tags: [{ anchor: "pest", text: `${t("landing.story.pests.armyworm")} 87%`, tone: "destructive" }],
            },
            {
              title: t("landing.story.decide.title"),
              text: t("landing.story.decide.text"),
              example: {
                caption: t("landing.story.decide.example"),
                head: [t("farms.fields.farmId"), t("scans.fields.status")],
                rows: [
                  ["HF-P-000124", { text: t("landing.preview.approved"), tone: "success" }],
                  ["HF-P-000125", { text: t("landing.preview.waiting"), tone: "warning" }],
                  ["HF-P-000126", { text: t("landing.preview.approved"), tone: "success" }],
                  ["HF-P-000127", { text: t("landing.preview.correction"), tone: "destructive" }],
                ],
              },
              tags: [
                { anchor: "field0", text: "000124", tone: "success" },
                { anchor: "field1", text: "000125", tone: "warning" },
                { anchor: "field2", text: "000126", tone: "success" },
                { anchor: "field3", text: "000127", tone: "destructive" },
              ],
            },
          ]}
          labels={{ pause: t("landing.story.pause"), play: t("landing.story.play"), start: t("common.home"), steps: t("landing.story.steps") }}
        />

        {/* The rest of the site in one screen */}
        <section id="features" className="flex min-h-[calc(100svh-4rem)] scroll-mt-16 flex-col">
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-4 py-8 sm:px-6">
            <div className="text-center">
              <h2 className="text-2xl font-semibold tracking-tight text-primary text-balance lg:text-3xl">{t("landing.features.title")}</h2>
              <ul className="mt-3 hidden flex-wrap justify-center gap-x-6 gap-y-2 sm:flex">
                {highlights.map(([Icon, label]) => (
                  <li key={label} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="size-4 text-brand-accent" aria-hidden />
                    {label}
                  </li>
                ))}
              </ul>
            </div>
            <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              {FEATURES.map(([key, Icon]) => (
                <li key={key} className="flex items-center gap-3 rounded-xl border bg-card p-3 lg:block lg:p-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <div className="lg:mt-3">
                    <h3 className="text-sm font-semibold text-primary">{t(`landing.features.${key}.title`)}</h3>
                    <p className="mt-1 hidden text-sm text-muted-foreground lg:block">{t(`landing.features.${key}.text`)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-col items-center justify-between gap-4 rounded-xl bg-primary px-6 py-5 text-center text-primary-foreground sm:flex-row sm:text-left">
              <div>
                <h2 className="text-lg font-semibold">{t("landing.cta.title")}</h2>
                <p className="hidden text-sm text-sidebar-muted-foreground sm:block">{t("landing.cta.text")}</p>
              </div>
              <Button asChild className="h-11 bg-brand-accent px-6 text-base text-brand-accent-foreground hover:bg-brand-accent/90">
                <Link href={primaryHref}>
                  {primaryLabel}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          </div>
          <footer className="border-t bg-card">
            <p className="mx-auto max-w-6xl px-4 py-4 text-center text-sm text-muted-foreground sm:px-6">
              {`© ${new Date().getFullYear()} ${t("common.company")}. `}
              {t("landing.footer.rights")}
            </p>
          </footer>
        </section>
      </main>
    </div>
  );
}
