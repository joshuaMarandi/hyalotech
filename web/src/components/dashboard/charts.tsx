"use client";

import { useId, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

// Single-series charts: one hue (chart-1), no legend (the card title names
// the series), hover tooltip on every bar, recessive grid.
const config = { count: { label: "count", color: "var(--chart-1)" } } satisfies ChartConfig;

function Empty() {
  const t = useTranslations("dashboard");
  return (
    <div className="flex h-full min-h-40 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
      {t("chartEmpty")}
    </div>
  );
}

/** Counts over time: months (YYYY-MM) or days (YYYY-MM-DD). */
export function TimeColumns({ data, unit, countLabel }: { data: { key: string; count: number }[]; unit: "month" | "day"; countLabel: "farmers" | "responses" }) {
  const t = useTranslations("dashboard");
  const format = useFormatter();
  if (!data.some((d) => d.count > 0)) return <Empty />;
  const rows = data.map((d) => {
    const date = new Date(unit === "month" ? `${d.key}-01T12:00:00` : `${d.key}T12:00:00`);
    return {
      ...d,
      short: unit === "month" ? format.dateTime(date, { month: "short" }) : format.dateTime(date, { day: "numeric" }),
      long: unit === "month" ? format.dateTime(date, { month: "long", year: "numeric" }) : format.dateTime(date, { weekday: "short", day: "numeric", month: "short" }),
    };
  });
  return (
    <ChartContainer config={config} className="h-56 w-full">
      <BarChart data={rows} margin={{ left: 0, right: 4, top: 16, bottom: 0 }} barCategoryGap="25%">
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" fontSize={12} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} fontSize={12} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={<ChartTooltipContent hideIndicator labelKey="long" nameKey="count" formatter={(v) => t(`count.${countLabel}`, { count: Number(v) })} />}
        />
        <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartContainer>
  );
}

/** Ranked categories (regions, crops), largest first, labelled at the bar end. */
export function RankedBars({ data, countLabel, limit = 8 }: { data: { label: string; count: number }[]; countLabel: "farmers" | "farms"; limit?: number }) {
  const t = useTranslations("dashboard");
  if (data.length === 0) return <Empty />;
  // More categories than fit are folded into "Other" instead of a long tail.
  const top = data.slice(0, limit);
  const rest = data.slice(limit).reduce((s, d) => s + d.count, 0);
  const rows = rest > 0 ? [...top, { label: t("other"), count: rest }] : top;
  return (
    <ChartContainer config={config} className="w-full" style={{ height: rows.length * 34 + 16 }}>
      <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 44, top: 4, bottom: 4 }} barCategoryGap={6}>
        <XAxis type="number" dataKey="count" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={112} tickLine={false} axisLine={false} fontSize={12} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={<ChartTooltipContent hideIndicator labelKey="label" nameKey="count" formatter={(v) => t(`count.${countLabel}`, { count: Number(v) })} />}
        />
        <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="count" position="right" className="fill-foreground" fontSize={12} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const RANGES = [3, 6, 12] as const;

/**
 * Monthly counts as a filled line with a 3, 6 or 12 month switch. One series,
 * so no legend; the card title names it. Crosshair tooltip on hover.
 */
export function TrendArea({ data, countLabel }: { data: { key: string; count: number }[]; countLabel: "farmers" | "responses" }) {
  const t = useTranslations("dashboard");
  const format = useFormatter();
  const gradient = useId().replace(/:/g, "");
  const [months, setMonths] = useState<(typeof RANGES)[number]>(12);
  const rows = data.slice(-months).map((d) => {
    const date = new Date(`${d.key}-01T12:00:00`);
    return { ...d, short: format.dateTime(date, { month: "short" }), long: format.dateTime(date, { month: "long", year: "numeric" }) };
  });
  return (
    <div className="space-y-3">
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        value={String(months)}
        onValueChange={(v) => v && setMonths(Number(v) as (typeof RANGES)[number])}
        aria-label={t("range.label")}
        className="ml-auto"
      >
        {RANGES.map((m) => (
          <ToggleGroupItem key={m} value={String(m)} className="rounded-full px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {t(`range.m${m}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {!rows.some((d) => d.count > 0) ? (
        <Empty />
      ) : (
        <ChartContainer config={config} className="h-64 w-full">
          <AreaChart data={rows} margin={{ left: 0, right: 8, top: 12, bottom: 0 }}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-count)" stopOpacity={0.45} />
                <stop offset="100%" stopColor="var(--color-count)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} fontSize={12} />
            <ChartTooltip
              cursor={{ stroke: "var(--color-count)", strokeDasharray: "4 4" }}
              content={<ChartTooltipContent hideIndicator labelKey="long" nameKey="count" formatter={(v) => t(`count.${countLabel}`, { count: Number(v) })} />}
            />
            <Area
              dataKey="count"
              type="monotone"
              stroke="var(--color-count)"
              strokeWidth={2}
              fill={`url(#${gradient})`}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}

/** A small trend line without axes, for a figure tile. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const gradient = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const rows = values.map((count, i) => ({ i, count }));
  return (
    <ChartContainer config={config} className={cn("h-14 w-full", className)} aria-hidden>
      <AreaChart data={rows} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-count)" stopOpacity={0.4} />
            <stop offset="100%" stopColor="var(--color-count)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area dataKey="count" type="monotone" stroke="var(--color-count)" strokeWidth={2} fill={`url(#${gradient})`} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  );
}

/**
 * Shares of a whole as a ring, with the total in the middle and a legend that
 * names every slice with its count and percentage (identity never by colour alone).
 */
export function ShareDonut({ items, total, totalLabel }: { items: { label: string; value: number; color: string }[]; total: number; totalLabel: string }) {
  const format = useFormatter();
  if (total === 0) return <Empty />;
  const shown = items.filter((x) => x.value > 0);
  const donutConfig = Object.fromEntries(items.map((x) => [x.label, { label: x.label, color: x.color }])) satisfies ChartConfig;
  return (
    <div className="flex flex-col items-center gap-5">
      <ChartContainer config={donutConfig} className="aspect-square h-48 shrink-0">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey="label" formatter={(v, n) => `${n}: ${format.number(Number(v))}`} hideLabel />} />
          <Pie data={shown} dataKey="value" nameKey="label" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="var(--card)" strokeWidth={2} cornerRadius={4}>
            {shown.map((x) => (
              <Cell key={x.label} fill={x.color} />
            ))}
          </Pie>
        </PieChart>
      </ChartContainer>
      <div className="w-full min-w-0 space-y-3">
        <div className="text-center">
          <p className="text-xs text-muted-foreground">{totalLabel}</p>
          <p className="text-2xl font-semibold tracking-tight text-figure tabular-nums">{format.number(total)}</p>
        </div>
        <ul className="space-y-2 text-sm">
          {items.map((x) => (
            <li key={x.label} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: x.color }} aria-hidden />
              <span className="flex-1 truncate">{x.label}</span>
              <span className="font-medium tabular-nums">{format.number(x.value)}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">{`${Math.round((x.value / total) * 100)}%`}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
