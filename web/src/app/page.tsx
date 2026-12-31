import type { Metadata } from "next";
import { TZ_CREDIT } from "@/lib/locations/tz-api";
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
    <div className="light min-h-screen bg-background text-foreground">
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
        <section id="features" className="scroll-mt-16">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:py-14">
            <div className="text-center">
              <h2 className="text-2xl font-semibold tracking-tight text-primary text-balance lg:text-3xl">{t("landing.features.title")}</h2>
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
        </section>
      </main>

      <footer className="bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 space-y-4 lg:col-span-1">
            <BrandMark name={t("common.appName")} inverted />
            <p className="max-w-sm text-sm leading-relaxed text-sidebar-muted-foreground">{t("landing.footer.about")}</p>
            <ul className="space-y-2">
              {highlights.map(([Icon, label]) => (
                <li key={label} className="flex items-center gap-2 text-sm text-sidebar-muted-foreground">
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <FooterColumn title={t("landing.footer.platform")}>
            <FooterLink href="#main">{t("common.home")}</FooterLink>
            <FooterLink href="#features">{t("landing.footer.features")}</FooterLink>
            <FooterLink href={primaryHref}>{primaryLabel}</FooterLink>
            {signedIn ? null : <FooterLink href="/register">{t("auth.createBuyerAccount")}</FooterLink>}
          </FooterColumn>
          <FooterColumn title={t("landing.footer.modules")}>
            {(["peopleLand", "fieldOps", "soilLab", "cropProtection"] as const).map((key) => (
              <li key={key} className="text-sm text-sidebar-muted-foreground">
                {t(`nav.groups.${key}`)}
              </li>
            ))}
          </FooterColumn>
          <FooterColumn title={t("landing.footer.app")} className="col-span-2 lg:col-span-1">
            <li className="text-sm leading-relaxed text-sidebar-muted-foreground">{t("landing.footer.appText")}</li>
            {CONTACT.email || CONTACT.phone ? (
              <>
                <li className="pt-3 text-sm font-semibold text-primary-foreground">{t("landing.footer.contact")}</li>
                {CONTACT.email ? <FooterLink href={`mailto:${CONTACT.email}`}>{CONTACT.email}</FooterLink> : null}
                {CONTACT.phone ? <FooterLink href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}>{CONTACT.phone}</FooterLink> : null}
              </>
            ) : null}
          </FooterColumn>
        </div>
        <div className="border-t border-sidebar-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-sm text-sidebar-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>
              {`© ${new Date().getFullYear()} ${t("common.company")}. `}
              {t("landing.footer.rights")}
            </p>
            <p className="flex flex-col gap-1 sm:items-end">
              <span>hyalotech.hyalosustainers.com</span>
              <a href={TZ_CREDIT.href} target="_blank" rel="noreferrer" className="text-xs hover:underline">
                {TZ_CREDIT.text}
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Company contact shown in the footer when filled in. Left empty until the company supplies it. */
const CONTACT: { email?: string; phone?: string } = {};

function FooterColumn({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-4 space-y-2.5">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  const className = "text-sm text-sidebar-muted-foreground transition-colors hover:text-primary-foreground";
  return (
    <li>
      {href.startsWith("/") ? (
        <Link href={href} className={className}>
          {children}
        </Link>
      ) : (
        <a href={href} className={className}>
          {children}
        </a>
      )}
    </li>
  );
}
