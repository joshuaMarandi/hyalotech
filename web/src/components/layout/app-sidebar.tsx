"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useSession } from "@/components/providers/session-provider";
import type { ShellCounts } from "@/lib/auth";
import { visibleNavigation, type BadgeKey, type NavGroup } from "@/lib/navigation";
import { UserAvatar, UserMenu } from "./user-menu";

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
// Among siblings the longest matching href wins (/surveys vs /surveys/assignments).
const isActiveChild = (pathname: string, href: string, siblings: { href: string }[]) =>
  isActive(pathname, href) && !siblings.some((s) => s.href.length > href.length && isActive(pathname, s.href));

const activeClass = "data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground";

const groupHasActive = (group: NavGroup, pathname: string) =>
  group.items.some((i) => isActive(pathname, i.href) || i.children?.some((c) => isActive(pathname, c.href)));

function Badge({ count }: { count?: number }) {
  if (!count) return null;
  return <SidebarMenuBadge className="rounded-full bg-warning px-1.5 text-warning-foreground tabular-nums">{count > 99 ? "99+" : count}</SidebarMenuBadge>;
}

/**
 * Navigation from lib/navigation.ts, filtered by permission. Groups fold
 * open one at a time; the group holding the current page starts open.
 * Items needing action carry a warning count.
 */
export function AppSidebar() {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const pathname = usePathname();
  const session = useSession();
  const { isMobile, setOpenMobile, state } = useSidebar();
  // In icon mode every group shows its icons; folding only applies when expanded.
  const iconMode = state === "collapsed" && !isMobile;
  const groups = visibleNavigation(session.permissions, session.role);
  const [open, setOpen] = useState<string | null>(() => groups.find((g) => groupHasActive(g, pathname))?.title ?? null);
  const counts = session.counts as ShellCounts & Record<BadgeKey, number | undefined>;
  // On phones the sidebar is a sheet: close it once a link is chosen.
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={tc("appName")}>
              <Link href="/dashboard" onClick={closeOnPhone}>
                <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
                  <Image src="/brand/logo.png" alt="" width={32} height={32} className="size-7" priority />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-semibold">Hyalosustainers</span>
                  <span className="text-xs text-sidebar-muted-foreground">{tc("appName")}</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {groups.map((group) => {
          const single = group.items.length === 1 && !group.items[0].children?.length;
          const items = (
            <SidebarMenu>
              {group.items.map((item) =>
                item.children && item.children.length > 0 ? (
                  <Collapsible key={item.href} asChild defaultOpen={isActive(pathname, item.href)} className="group/item">
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={t(item.title)} isActive={isActive(pathname, item.href)} className="h-10">
                          <item.icon aria-hidden />
                          <span>{t(item.title)}</span>
                          <ChevronRight aria-hidden className="ml-auto transition-transform group-data-[state=open]/item:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {item.children.map((child) => (
                            <SidebarMenuSubItem key={child.href} className="relative">
                              <SidebarMenuSubButton asChild isActive={isActiveChild(pathname, child.href, item.children!)} className={`h-9 ${activeClass}`}>
                                <Link href={child.href} onClick={closeOnPhone}>
                                  <span>{t(child.title)}</span>
                                </Link>
                              </SidebarMenuSubButton>
                              {child.badge && counts[child.badge] ? (
                                <span className="absolute top-1/2 right-1 -translate-y-1/2 rounded-full bg-warning px-1.5 text-xs font-medium text-warning-foreground tabular-nums">
                                  {counts[child.badge]}
                                </span>
                              ) : null}
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                ) : (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild tooltip={t(item.title)} isActive={isActive(pathname, item.href)} className={`h-10 ${activeClass}`}>
                      <Link href={item.href} onClick={closeOnPhone}>
                        <item.icon aria-hidden />
                        <span>{t(item.title)}</span>
                      </Link>
                    </SidebarMenuButton>
                    <Badge count={item.badge ? counts[item.badge] : undefined} />
                  </SidebarMenuItem>
                ),
              )}
            </SidebarMenu>
          );

          if (single) {
            return (
              <SidebarGroup key={group.title} className="py-1">
                {items}
              </SidebarGroup>
            );
          }
          const isOpen = iconMode || open === group.title;
          return (
            <Collapsible key={group.title} open={isOpen} onOpenChange={(o) => setOpen(o ? group.title : null)} className="group/group">
              <SidebarGroup className="py-1">
                <SidebarGroupLabel asChild className="text-sidebar-muted-foreground hover:text-sidebar-foreground">
                  <CollapsibleTrigger className="w-full">
                    {t(`groups.${group.title}`)}
                    <ChevronRight aria-hidden className="ml-auto transition-transform group-data-[state=open]/group:rotate-90" />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                <CollapsibleContent>
                  <SidebarGroupContent>{items}</SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu
              side={isMobile ? "top" : "right"}
              trigger={
                <SidebarMenuButton size="lg" tooltip={session.name || session.email}>
                  <UserAvatar name={session.name} email={session.email} avatarUrl={session.avatarUrl} />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="truncate text-sm font-medium">{session.name || session.email}</span>
                    <span className="truncate text-xs text-sidebar-muted-foreground">{session.email}</span>
                  </span>
                  <ChevronsUpDown aria-hidden className="ml-auto size-4" />
                </SidebarMenuButton>
              }
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
