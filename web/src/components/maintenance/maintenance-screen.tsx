import Link from "next/link";
import { Wrench } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { BrandMark } from "@/components/marketing/brand";
import type { MaintenanceStatus } from "@/lib/maintenance";

/** Full page shown to everyone except Super Admins while maintenance mode is on, signed in or not. */
export async function MaintenanceScreen({
  status,
  retryHref = "/dashboard",
  signedIn = true,
}: {
  status: MaintenanceStatus;
  /** Where "Try again" goes: the page the visitor asked for */
  retryHref?: string;
  signedIn?: boolean;
}) {
  const t = await getTranslations();
  const format = await getFormatter();
  return (
    <div className="flex min-h-screen flex-col bg-background px-6 py-6">
      <div className="flex items-center justify-between gap-4">
        <BrandMark name={t("common.appName")} />
        <LanguageSwitcher />
      </div>
      <main className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-md space-y-6 rounded-xl border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted">
            <Wrench className="size-6 text-primary" aria-hidden />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-primary">{t("maintenance.title")}</h1>
            <p className="text-sm text-muted-foreground">{t("maintenance.text")}</p>
          </div>
          {status.message ? <p className="rounded-lg border bg-muted px-4 py-3 text-sm text-foreground">{status.message}</p> : null}
          {status.since ? (
            <p className="text-xs text-muted-foreground">
              {t("maintenance.since", { time: format.dateTime(new Date(status.since), { dateStyle: "medium", timeStyle: "short" }) })}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href={retryHref}>{t("maintenance.tryAgain")}</Link>
            </Button>
            {signedIn ? (
              <Button asChild variant="outline">
                <Link href="/auth/signout" prefetch={false}>
                  {t("auth.signOut")}
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </main>
      <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
        {/* The small way in: only a Super Admin gets past maintenance after signing in. */}
        {!signedIn ? (
          <Link href="/login?admin=1" className="rounded-sm px-1 underline-offset-4 hover:text-foreground hover:underline">
            {t("maintenance.adminSignIn")}
          </Link>
        ) : null}
        <p>{`© ${new Date().getFullYear()} ${t("common.company")}`}</p>
      </div>
    </div>
  );
}

/** Thin notice above every page for Super Admins while maintenance mode is on. */
export async function MaintenanceBanner() {
  const t = await getTranslations();
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive md:px-6">
      <span className="flex items-center gap-2">
        <Wrench className="size-4 shrink-0" aria-hidden />
        {t("maintenance.banner")}
      </span>
      <Link href="/admin/settings?tab=system" className="font-medium underline underline-offset-4">
        {t("maintenance.manage")}
      </Link>
    </div>
  );
}
