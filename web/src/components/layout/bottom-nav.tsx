"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, LayoutDashboard, TestTube, Tractor, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSession } from "@/components/providers/session-provider";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard", icon: LayoutDashboard, title: "dashboard", module: "dashboard" },
  { href: "/farmers", icon: Users, title: "farmers", module: "farmers" },
  { href: "/farms", icon: Tractor, title: "farms", module: "farms" },
  { href: "/surveys/assignments", icon: ClipboardList, title: "surveyAssignments", module: "survey_assignments" },
  { href: "/soil/samples", icon: TestTube, title: "soilSamples", module: "soil_samples" },
] as const;

/** Large-icon bar at the bottom of the screen for field officers on phones. */
export function BottomNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { role, permissions } = useSession();
  if (role !== "field_officer") return null;
  const items = ITEMS.filter((i) => can(permissions, i.module, "view"));
  return (
    <nav aria-label={t("groups.overview")} className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium", active ? "text-brand-accent" : "text-muted-foreground")}
              >
                <item.icon className="size-6" aria-hidden />
                <span className="truncate">{t(item.title)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
