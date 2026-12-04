"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Leaf } from "lucide-react";
import { useTranslations } from "next-intl";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { visibleNavigation } from "@/lib/navigation";
import { useSession } from "@/components/providers/session-provider";

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
// Among siblings the longest matching href wins (/surveys vs /surveys/assignments).
const isActiveChild = (pathname: string, href: string, siblings: { href: string }[]) =>
  isActive(pathname, href) && !siblings.some((s) => s.href.length > href.length && isActive(pathname, s.href));

// Active item: solid brand accent fill (#1D4ED8). Hover: one step lighter than the sidebar.
const activeClass = "data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground";

export function AppSidebar() {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const pathname = usePathname();
  const groups = visibleNavigation(useSession().permissions);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={tc("appName")}>
              <Link href="/dashboard">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <Leaf className="size-4" aria-hidden />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-semibold">{tc("appName")}</span>
                  <span className="text-xs text-sidebar-muted-foreground">Hyalosustainers</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel className="text-sidebar-muted-foreground">{t(`groups.${group.title}`)}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) =>
                item.children && item.children.length > 0 ? (
                  <Collapsible key={item.href} asChild defaultOpen={isActive(pathname, item.href)} className="group/collapsible">
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={t(item.title)} isActive={isActive(pathname, item.href)}>
                          <item.icon aria-hidden />
                          <span>{t(item.title)}</span>
                          <ChevronRight
                            aria-hidden
                            className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90"
                          />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {item.children.map((child) => (
                            <SidebarMenuSubItem key={child.href}>
                              <SidebarMenuSubButton asChild isActive={isActiveChild(pathname, child.href, item.children!)} className={activeClass}>
                                <Link href={child.href}>
                                  <span>{t(child.title)}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                ) : (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild tooltip={t(item.title)} isActive={isActive(pathname, item.href)} className={activeClass}>
                      <Link href={item.href}>
                        <item.icon aria-hidden />
                        <span>{t(item.title)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ),
              )}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
