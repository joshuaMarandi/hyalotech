"use client";

import { Footprints, LocateFixed } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LiveWalk } from "@/components/map/use-live-walks";
import { polygonAreaHa, toPolygon } from "@/lib/geo";

/** Boundary walks in progress, each with a button that zooms the map to it. */
export function LiveWalksPanel({ walks, onShow }: { walks: LiveWalk[]; onShow: (id: string) => void }) {
  const t = useTranslations("farmMap.live");
  const format = useFormatter();
  const now = useNow({ updateInterval: 5_000 });

  if (!walks.length) return null;

  return (
    <section aria-label={t("title")} className="rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium">
        <Footprints className="size-4 text-warning" aria-hidden />
        {t("title")}
        <Badge variant="neutral">{walks.length}</Badge>
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {walks.map((w) => {
          const area = polygonAreaHa(toPolygon(w.points));
          return (
            <li key={w.id} className="min-w-64 shrink-0 space-y-1 rounded-md border bg-card p-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{w.officerName || t("unknownOfficer")}</span>
                <Badge variant={w.status === "walking" ? "default" : "secondary"}>{t(w.status)}</Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {w.farmerName ? `${w.farmerCode ?? ""} ${w.farmerName}`.trim() : t("noFarmer")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("points", { count: w.points.length })}
                {area > 0 ? ` · ${t("area", { ha: format.number(area, { maximumFractionDigits: 2 }) })}` : ""}
                {w.accuracy !== null ? ` · ±${w.accuracy} m` : ""}
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{t("updated", { time: format.relativeTime(new Date(w.updatedAt), now) })}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => onShow(w.id)}>
                  <LocateFixed aria-hidden />
                  {t("show")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
