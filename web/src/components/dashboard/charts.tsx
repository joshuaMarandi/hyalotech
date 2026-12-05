"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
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
