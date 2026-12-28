import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { BrandMark } from "@/components/marketing/brand";
import { getMaintenance } from "@/lib/maintenance";
import { AuthShell } from "../auth-shell";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create a buyer account" };

export default async function RegisterPage() {
  const t = await getTranslations();
  const maintenance = await getMaintenance();
  if (maintenance.enabled) return <MaintenanceScreen status={maintenance} retryHref="/register" signedIn={false} />;

  return (
    <AuthShell>
      <div className="w-full max-w-md space-y-8">
        <BrandMark name={t("common.appName")} className="lg:hidden" />
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-figure">{t("register.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("register.description")}</p>
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <RegisterForm />
        </div>
        <p className="text-center text-sm text-muted-foreground">
          {t("register.haveAccount")}{" "}
          <Link href="/login" className="font-medium text-secondary underline-offset-4 hover:underline">
            {t("auth.signIn")}
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
