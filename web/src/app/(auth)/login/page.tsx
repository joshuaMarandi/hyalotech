import type { Metadata } from "next";
import { Leaf } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const t = await getTranslations();
  const params = await searchParams;
  const next = typeof params.next === "string" && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/dashboard";
  const inactive = params.reason === "inactive";

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-10 text-primary-foreground lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-accent">
            <Leaf className="size-5" aria-hidden />
          </span>
          {t("common.appName")}
        </div>
        <div className="space-y-2">
          <p className="text-3xl font-semibold leading-tight">{t("auth.brandTagline")}</p>
          <p className="text-sm text-sidebar-muted-foreground">{t("common.company")}</p>
        </div>
      </div>

      <div className="flex flex-col p-6">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle className="text-xl text-primary">{t("auth.signInTitle")}</CardTitle>
              <CardDescription>{t("auth.signInDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <LoginForm next={next} initialError={inactive ? "inactive" : undefined} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
