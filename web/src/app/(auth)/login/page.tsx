import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardList, CloudOff, Map, Users, Wrench } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { BrandMark, FieldPattern } from "@/components/marketing/brand";
import { getMaintenance } from "@/lib/maintenance";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const t = await getTranslations();
  const params = await searchParams;
  const next = typeof params.next === "string" && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/dashboard";
  const inactive = params.reason === "inactive";
  const maintenance = await getMaintenance();
  // During maintenance the sign-in form is only at /login?admin=1, for Super
  // Admins; anyone else who signs in there still gets the maintenance page.
  if (maintenance.enabled && !maintenance.exempt && params.admin !== "1") {
    return <MaintenanceScreen status={maintenance} retryHref="/login" signedIn={false} />;
  }

  // Feature names already used on the landing page.
  const points = [
    [Users, t("landing.features.farmers.title")],
    [Map, t("landing.features.farms.title")],
    [ClipboardList, t("landing.features.surveys.title")],
    [CloudOff, t("landing.highlights.offline")],
  ] as const;

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col">
        <FieldPattern className="text-primary-foreground opacity-[0.08]" />
        <div className="relative">
          <Link href="/" aria-label={t("auth.backToHome")} className="inline-flex rounded-lg focus-visible:ring-3 focus-visible:ring-sidebar-ring focus-visible:outline-none">
            <BrandMark name={t("common.appName")} inverted />
          </Link>
        </div>
        <div className="relative mt-auto max-w-md space-y-8">
          <p className="text-4xl font-semibold leading-tight tracking-tight text-balance">{t("auth.brandTagline")}</p>
          <ul className="grid grid-cols-2 gap-3">
            {points.map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-3 rounded-lg border border-sidebar-border bg-sidebar-accent px-3 py-3 text-sm">
                <Icon className="size-4 shrink-0 text-sidebar-ring" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
          <p className="text-sm text-sidebar-muted-foreground">{t("common.company")}</p>
        </div>
      </aside>

      {/* Form */}
      <main className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden />
            {t("auth.backToHome")}
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm space-y-8">
            <BrandMark name={t("common.appName")} className="lg:hidden" />
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-figure">{t("auth.signInTitle")}</h1>
              <p className="text-sm text-muted-foreground">{t("auth.signInDescription")}</p>
            </div>
            {maintenance.enabled ? (
              <Alert>
                <Wrench aria-hidden />
                <AlertTitle>{t("maintenance.title")}</AlertTitle>
                <AlertDescription>
                  <p>{t("maintenance.loginNotice")}</p>
                  {maintenance.message ? <p>{maintenance.message}</p> : null}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <LoginForm next={next} initialError={inactive ? "inactive" : undefined} idle={params.reason === "idle"} />
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          {`© ${new Date().getFullYear()} ${t("common.company")}`}
        </p>
      </main>
    </div>
  );
}
