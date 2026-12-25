"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCounts } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type NotificationRow = { id: string; kind: string; title: string; body: string | null; href: string | null; read_at: string | null; created_at: string };

export function useNotifications(limit: number) {
  return useQuery({
    queryKey: ["notifications", limit],
    queryFn: async () => {
      const { data, error } = await createClient().from("notifications").select("id, kind, title, body, href, read_at, created_at").order("created_at", { ascending: false }).limit(limit);
      if (error) throw error;
      return data as NotificationRow[];
    },
  });
}

/** Bell with the unread count, the latest notifications and "View all". */
export function NotificationsBell() {
  const t = useTranslations("topbar");
  const format = useFormatter();
  const initial = useCounts().unread_notifications;
  const queryClient = useQueryClient();
  const { data, isLoading } = useNotifications(8);
  const unread = data ? data.filter((n) => !n.read_at).length : initial;

  const markAll = async () => {
    await createClient().rpc("mark_notifications_read", {});
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? t("notificationsUnread", { count: unread }) : t("notifications")}>
          <Bell aria-hidden />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-destructive-foreground tabular-nums">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="text-sm font-semibold">{t("notifications")}</span>
          {unread > 0 ? (
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void markAll()}>
              {t("markAllRead")}
            </Button>
          ) : null}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {isLoading ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{t("loading")}</p>
          ) : !data || data.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{t("noNotifications")}</p>
          ) : (
            <ul>
              {data.map((n) => {
                const body = (
                  <div className={cn("space-y-0.5 px-4 py-2.5", !n.read_at && "bg-accent")}>
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body ? <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p> : null}
                    <p className="text-xs text-muted-foreground">{format.relativeTime(new Date(n.created_at))}</p>
                  </div>
                );
                return (
                  <li key={n.id} className="border-b last:border-0">
                    {n.href ? (
                      <Link href={n.href} className="block hover:bg-muted">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="border-t p-1.5">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link href="/notifications">{t("viewAll")}</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
