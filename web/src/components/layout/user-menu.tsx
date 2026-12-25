"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Languages, LogOut, User } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/components/providers/session-provider";
import { locales } from "@/i18n/config";
import { signOut } from "@/lib/actions/auth";
import { setLocale } from "@/lib/actions/locale";

export function initials(name: string, fallback: string) {
  const parts = (name || fallback).trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "U";
}

/** Account menu: profile, language and sign out. Used in the top bar and the sidebar footer. */
export function UserMenu({ trigger, side = "bottom" }: { trigger?: React.ReactNode; side?: "bottom" | "right" | "top" }) {
  const t = useTranslations();
  const { name, email, role, avatarUrl } = useSession();
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const changeLocale = (value: string) =>
    startTransition(async () => {
      await setLocale(value);
      router.refresh();
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon" className="rounded-full" aria-label={t("topbar.profile")}>
            <UserAvatar name={name} email={email} avatarUrl={avatarUrl} />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">{name || email}</span>
            <span className="truncate text-xs text-muted-foreground">{email}</span>
            <span className="text-xs text-muted-foreground">{t(`roles.${role}`)}</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <User aria-hidden />
            {t("topbar.profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={pending}>
            <Languages aria-hidden />
            {t("topbar.language")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={locale} onValueChange={changeLocale}>
              {locales.map((l) => (
                <DropdownMenuRadioItem key={l} value={l}>
                  {t(`language.${l}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut aria-hidden />
              {t("topbar.signOut")}
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UserAvatar({ name, email, avatarUrl, className = "size-8" }: { name: string; email: string; avatarUrl: string | null; className?: string }) {
  return (
    <Avatar className={className}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback className="bg-primary text-xs text-primary-foreground">{initials(name, email)}</AvatarFallback>
    </Avatar>
  );
}
