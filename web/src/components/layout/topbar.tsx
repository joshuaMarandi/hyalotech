"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { findNav } from "@/lib/navigation";
import { Breadcrumbs } from "./breadcrumbs";
import { CommandMenu } from "./command-menu";
import { IdleCountdown } from "./idle-countdown";
import { NotificationsBell } from "./notifications-bell";
import { HeaderToolsSlot, usePageInfo } from "./page-context";
import { QuickCreate } from "./quick-create";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

/**
 * Sticky top bar: sidebar toggle, breadcrumb above the page title (its
 * explanation on hover or focus), then the page's tools, search, quick
 * create, idle countdown, theme, notifications and the account menu.
 */
export function Topbar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const page = usePageInfo();
  const nav = findNav(pathname);
  const title = page.title ?? (nav ? t(nav.title) : pathname.startsWith("/profile") ? t("profile") : null);

  return (
    <header className="app-topbar glass-bar sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b px-3 md:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />
      <div className="min-w-0 flex-1">
        <Breadcrumbs record={page.record} />
        {title ? (
          page.description ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <h1 tabIndex={0} className="truncate text-base leading-tight font-semibold text-figure outline-none focus-visible:underline">
                  {title}
                </h1>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start" className="max-w-sm">
                {page.description}
              </TooltipContent>
            </Tooltip>
          ) : (
            <h1 className="truncate text-base leading-tight font-semibold text-figure">{title}</h1>
          )
        ) : null}
      </div>
      <div className="flex items-center gap-1 sm:gap-1.5">
        <HeaderToolsSlot />
        <CommandMenu />
        <QuickCreate />
        <IdleCountdown />
        <ThemeToggle />
        <NotificationsBell />
        <UserMenu />
      </div>
    </header>
  );
}
