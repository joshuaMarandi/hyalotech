"use client";

import { Bell, Inbox } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/shared/empty-state";

/** Notifications bell. The notifications table and realtime feed arrive with the modules that create them. */
export function NotificationsBell() {
  const t = useTranslations("topbar");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("notifications")}>
          <Bell aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-4 py-3 text-sm font-medium">{t("notifications")}</div>
        <EmptyState icon={Inbox} title={t("noNotifications")} className="border-0 py-8" />
      </PopoverContent>
    </Popover>
  );
}
