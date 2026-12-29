"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Point = { date: string; mean: number; min: number; max: number; clear: number };
type Series = { key: string; label: string; blockType: string | null; points: Point[] };
type Answer = { enabled: boolean; mapped?: boolean; days?: number; series: Series[] };

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--muted-foreground)"];
const PERIODS = [90, 180, 365] as const;

/**
 * Crop health from Sentinel-2: the average NDVI inside the boundary on the
 * latest usable image, and its trend over the season. For a demonstration
 * plot there is one line per mapped block, so a treatment can be compared
 * with the farmer's practice.
 */
export function NdviSummary({ kind, id, blockTypeLabel }: { kind: "farm" | "demo_plot"; id: string; blockTypeLabel?: (type: string) => string }) {
  const t = useTranslations("map.ndvi");
  const fmt = useFormatter();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(180);
  const q = useQuery({
    queryKey: ["ndvi", kind, id, days],
    staleTime: 3600_000,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/v1/imagery/ndvi?kind=${kind}&id=${id}&days=${days}`);
      const body = (await res.json().catch(() => null)) as { data?: Answer; error?: { code: string } } | null;
      if (!res.ok || !body?.data) throw new Error(body?.error?.code ?? "error");
      return body.data;
    },
  });

  const short = (d: string) => fmt.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "short" });
  const long = (d: string) => fmt.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "short", year: "numeric" });
  const series = q.data?.series ?? [];
  const name = (s: Series) =>
    s.key === "farm" ? t("farm") : s.key === "plot" ? t("plot") : `${s.label}${s.blockType && blockTypeLabel ? ` (${blockTypeLabel(s.blockType)})` : ""}`;

  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: name(s), color: COLORS[i % COLORS.length] }]));
  const byDate = new Map<string, Record<string, number | string>>();
  for (const s of series) {
    for (const p of s.points) {
      const row = byDate.get(p.date) ?? { date: p.date, short: short(p.date), long: long(p.date) };
      row[s.key] = p.mean;
      byDate.set(p.date, row);
    }
  }
  const rows = [...byDate.values()].sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
  const hasPoints = rows.length > 0;

  return (
    <section className="space-y-3" aria-label={t("title")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
        </div>
        <ToggleGroup type="single" variant="outline" size="sm" value={String(days)} onValueChange={(v) => v && setDays(Number(v) as typeof days)}>
          {PERIODS.map((p) => (
            <ToggleGroupItem key={p} value={String(p)}>
              {t("months", { n: Math.round(p / 30) })}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {q.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : q.isError ? (
        <div className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <span className="text-danger">{q.error.message === "rate_limited" ? t("busy") : t("failed")}</span>
          <Button size="sm" variant="outline" onClick={() => void q.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : !q.data.enabled ? (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">{t("notSetUp")}</p>
      ) : !q.data.mapped ? (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">{kind === "farm" ? t("notMappedFarm") : t("notMappedPlot")}</p>
      ) : !hasPoints ? (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">{t("noImages")}</p>
      ) : (
        <>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {series.map((s) => {
              const last = s.points.at(-1);
              return (
                <div key={s.key} className="rounded-md border p-2.5">
                  <dt className="truncate text-xs text-muted-foreground">{name(s)}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{last ? last.mean.toFixed(2) : "-"}</dd>
                  <dd className="text-xs text-muted-foreground">{last ? t("latest", { date: long(last.date), clear: last.clear }) : t("noImagesShort")}</dd>
                </div>
              );
            })}
          </dl>
          <ChartContainer config={config} className="h-56 w-full">
            <LineChart data={rows} margin={{ left: 4, right: 12, top: 8 }} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" fontSize={12} />
              <YAxis domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} tickLine={false} axisLine={false} width={32} fontSize={12} />
              <ChartTooltip content={<ChartTooltipContent labelKey="long" formatter={(v, n) => `${config[String(n)]?.label ?? n}: ${Number(v).toFixed(2)}`} />} />
              {series.length > 1 ? <ChartLegend content={<ChartLegendContent />} /> : null}
              {series.map((s) => (
                <Line key={s.key} dataKey={s.key} type="monotone" stroke={`var(--color-${s.key})`} strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
              ))}
            </LineChart>
          </ChartContainer>
          <p className="text-xs text-muted-foreground">{t("explain")}</p>
        </>
      )}
    </section>
  );
}
