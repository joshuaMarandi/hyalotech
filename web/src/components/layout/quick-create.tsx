"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/components/providers/session-provider";
import { creatableNavigation, findNav } from "@/lib/navigation";

/**
 * "New" menu: the current page's own record first, then everything else the
 * role may create. Hidden on a "new" page itself.
 */
export function QuickCreate() {
  const t = useTranslations();
  const pathname = usePathname();
  const items = creatableNavigation(useSession().permissions, useSession().role);
  if (items.length === 0 || pathname.endsWith("/new")) return null;
  const here = findNav(pathname);
  const sorted = [...items].sort((a, b) => Number(b.href === here?.href) - Number(a.href === here?.href));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" className="h-8 gap-1.5 px-2.5" aria-label={t("topbar.quickCreate")}>
          <Plus aria-hidden />
          <span className="hidden md:inline">{t("topbar.quickCreate")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t("topbar.quickCreate")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {sorted.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link href={`${item.href}/new`}>{t(`nav.${item.title}`)}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
