import type { Metadata } from "next";
import { ChartColumn } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const t = await getTranslations("dashboard");

  return (
    <>
      <PageHeader title={t("welcome", { name: user.profile.full_name || user.email || "" })} description={t("description")} />
      <EmptyState icon={ChartColumn} title={t("emptyTitle")} description={t("emptyDescription")} className="py-16" />
    </>
  );
}
