"use client";

import { useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TzCredit } from "@/components/forms/tz-location";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";

const LEVELS = ["regions", "districts", "wards", "villages"] as const;

/**
 * Locations come from the Tanzania Locations API by NOTE TZ. This shows how
 * many of the app's places are linked to it, and links every region and
 * district in one go (wards and streets are linked when people pick them).
 */
export function GeographySettings() {
  const t = useTranslations("settings.geoApi");
  const canEdit = useCan("settings", "edit");
  const qc = useQueryClient();
  const [pending, start] = useTransition();

  const counts = useQuery({
    queryKey: ["geo-counts"],
    queryFn: async () => {
      const db = createClient();
      const out: Record<string, { total: number; linked: number }> = {};
      for (const table of LEVELS) {
        const [all, linked] = await Promise.all([
          db.from(table).select("id", { count: "exact", head: true }),
          db.from(table).select("id", { count: "exact", head: true }).not("api_url", "is", null),
        ]);
        if (all.error) throw all.error;
        out[table] = { total: all.count ?? 0, linked: linked.count ?? 0 };
      }
      return out;
    },
  });

  const sync = () =>
    start(async () => {
      const res = await fetch("/api/v1/locations/sync", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { data?: { regions: number; districts: number }; error?: { message: string } } | null;
      if (!res.ok || !body?.data) return void toast.error(body?.error?.message ?? t("syncFailed"));
      toast.success(t("synced", { regions: body.data.regions, districts: body.data.districts }));
      await qc.invalidateQueries({ queryKey: ["geo-counts"] });
      await qc.invalidateQueries({ queryKey: ["ref"] });
    });

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {counts.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : counts.isError ? (
          <p className="text-sm text-danger">{t("countFailed")}</p>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-4">
            {LEVELS.map((l) => (
              <div key={l} className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">{t(`levels.${l}`)}</dt>
                <dd className="text-lg font-semibold tabular-nums">{counts.data[l].total}</dd>
                <dd className="text-xs text-muted-foreground">{t("linked", { n: counts.data[l].linked })}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-sm text-muted-foreground">{t("howItWorks")}</p>
        {canEdit ? (
          <Button type="button" variant="outline" disabled={pending} onClick={sync}>
            {pending ? <Spinner /> : <RefreshCw aria-hidden />}
            {pending ? t("syncing") : t("sync")}
          </Button>
        ) : null}
        <TzCredit />
      </CardContent>
    </Card>
  );
}
