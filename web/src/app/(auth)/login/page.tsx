import type { Metadata } from "next";
import Link from "next/link";
import { Wrench } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { BrandMark } from "@/components/marketing/brand";
import { getMaintenance } from "@/lib/maintenance";
import { AuthShell } from "../auth-shell";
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

  return (
    <AuthShell>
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
        {maintenance.enabled ? null : (
          <p className="text-center text-sm text-muted-foreground">
            {t("auth.buyerPrompt")}{" "}
            <Link href="/register" className="font-medium text-secondary underline-offset-4 hover:underline">
              {t("auth.createBuyerAccount")}
            </Link>
          </p>
        )}
      </div>
    </AuthShell>
  );
}
