"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { visibleNavigation } from "@/lib/navigation";
import { useSession } from "@/components/providers/session-provider";

/** Global search (Ctrl K). Phase 1 searches pages; records are added per module. */
export function CommandMenu() {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const groups = visibleNavigation(useSession().permissions, useSession().role);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        variant="outline"
        className="h-8 w-auto justify-start gap-2 bg-card px-2.5 text-muted-foreground lg:w-52"
        onClick={() => setOpen(true)}
      >
        <Search aria-hidden />
        <span className="hidden flex-1 text-left lg:inline">{t("topbar.searchPlaceholder")}</span>
        <Kbd className="hidden lg:inline-flex">{t("topbar.searchShortcut")}</Kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title={t("common.search")} description={t("topbar.commandPlaceholder")}>
        <CommandInput placeholder={t("topbar.commandPlaceholder")} />
        <CommandList>
          <CommandEmpty>{t("common.noResults")}</CommandEmpty>
          {groups.map((group) => (
            <CommandGroup key={group.title} heading={t(`nav.groups.${group.title}`)}>
              {group.items.flatMap((item) => [
                <CommandItem key={item.href} value={`${t(`nav.${item.title}`)} ${item.href}`} onSelect={() => go(item.href)}>
                  <item.icon aria-hidden />
                  {t(`nav.${item.title}`)}
                </CommandItem>,
                ...(item.children ?? []).map((child) => (
                  <CommandItem key={child.href} value={`${t(`nav.${child.title}`)} ${child.href}`} onSelect={() => go(child.href)}>
                    <item.icon aria-hidden />
                    {t(`nav.${item.title}`)} / {t(`nav.${child.title}`)}
                  </CommandItem>
                )),
              ])}
            </CommandGroup>
          ))}
          <CommandGroup heading={t("topbar.profile")}>
            <CommandItem value={`${t("nav.profile")} /profile`} onSelect={() => go("/profile")}>
              <User aria-hidden />
              {t("nav.profile")}
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
