import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireUser } from "@/lib/auth";
import { canViewModule, flatNavigation, navigation } from "@/lib/navigation";

/**
 * Placeholder for menu entries whose module is delivered in a later phase.
 * Unknown paths and modules the role cannot view return 404.
 */
export default async function ModulePlaceholder({ params }: PageProps<"/[...slug]">) {
  const { slug } = await params;
  const href = `/${slug.join("/")}`;
  const entry = flatNavigation().find((n) => n.href === href);
  if (!entry) notFound();

  const user = await requireUser();
  const moduleKey = navigation
    .flatMap((g) => g.items.flatMap((i) => [i, ...(i.children ?? [])]))
    .find((i) => i.href === href)?.module;
  if (!moduleKey || !canViewModule(user.permissions, moduleKey)) notFound();

  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t(`nav.${entry.title}`)} />
      <EmptyState
        icon={Construction}
        title={t("module.notBuiltTitle")}
        description={t("module.notBuiltDescription", { phase: entry.phase })}
        className="py-16"
      />
    </>
  );
}
