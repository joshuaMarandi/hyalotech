"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useNotifications } from "./notifications-bell";

export function NotificationsPage() {
  const t = useTranslations("topbar");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useNotifications(200);
  const unread = data?.some((n) => !n.read_at);

  const markAll = async () => {
    await createClient().rpc("mark_notifications_read", {});
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <>
      <PageHeader
        title={t("notifications")}
        actions={unread ? <Button variant="outline" onClick={() => void markAll()}>{t("markAllRead")}</Button> : null}
      />
      {error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error.message}</p> : null}
      <Card className="gap-0 py-0">
        {isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p>
        ) : !data || data.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("noNotifications")}</p>
        ) : (
          <ul>
            {data.map((n) => (
              <li key={n.id} className={cn("flex items-start justify-between gap-4 border-b px-4 py-3 last:border-0", !n.read_at && "bg-accent")}>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium">{n.href ? <Link href={n.href} className="hover:underline">{n.title}</Link> : n.title}</p>
                  {n.body ? <p className="text-sm text-muted-foreground">{n.body}</p> : null}
                </div>
                <time className="shrink-0 text-xs text-muted-foreground tabular-nums" dateTime={n.created_at}>
                  {format.dateTime(new Date(n.created_at), { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
