"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileSpreadsheet, HandCoins, Landmark, Package, Printer, Receipt, ShoppingCart, TrendingDown, TrendingUp, Wallet, Wheat } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCan, useSession } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { loadPnl, pnlArgs, pnlLineLabel, PNL_DIMS, PNL_FILTERS, type PnlDim, type PnlReport } from "@/lib/finance/pnl";
import { cn } from "@/lib/utils";
import { useCropOptions, useMoney, useSeasons } from "./shared";

const chartConfig = {
  revenue: { label: "revenue", color: "var(--chart-1)" },
  expenses: { label: "expenses", color: "var(--chart-4)" },
} satisfies ChartConfig;

const tone = (v: number) => (v < 0 ? "text-destructive" : v > 0 ? "text-success" : "");

/**
 * Farmer profit and loss (Part 5): worked out from sales, expenses and loan
 * repayments, never typed in. Every figure follows the date range and filters.
 */
export function FinancePage() {
  const t = useTranslations("finance");
  const tn = useTranslations("nav");
  const tc = useTranslations("table");
  const sw = useLocale() === "sw";
  const money = useMoney();
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { role } = useSession();
  const canExport = useCan("finance", "export");
  const args = pnlArgs(params);
  const [dim, setDim] = useState<PnlDim>("farm");

  const report = useQuery({
    queryKey: ["finance-pnl-report", args],
    queryFn: () => loadPnl(createClient() as unknown as SupabaseClient, args),
  });

  const setParam = (key: (typeof PNL_FILTERS)[number], value: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    if (key === "farmer") p.delete("farm");
    const s = p.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  };
  const filtered = PNL_FILTERS.some((k) => params.get(k));
  const query = params.toString();

  const links = [
    { href: "/farm-management/finance/sales", label: tn("sales"), icon: ShoppingCart, show: useCan("harvests", "view") },
    { href: "/farm-management/finance/expenses", label: tn("expenses"), icon: Receipt, show: useCan("expenses", "view") },
    { href: "/farm-management/finance/harvests", label: tn("harvests"), icon: Wheat, show: useCan("harvests", "view") },
    { href: "/farm-management/finance/loans", label: tn("loans"), icon: Landmark, show: useCan("loans", "view") },
  ].filter((l) => l.show);

  const words = { whole: t("pnl.wholeFarmLine"), none: t("pnl.notForFarm"), unknown: t("pnl.unknown") };
  const data = report.data;

  return (
    <>
      <DateRangeFilter defaultPeriod="this_year" />
      <PageHeader
        title={tn("finance")}
        description={t("pnl.description")}
        actions={
          <>
            {links.map((l) => (
              <Button key={l.href} variant="outline" asChild>
                <Link href={l.href}>
                  <l.icon aria-hidden />
                  {l.label}
                </Link>
              </Button>
            ))}
            {canExport ? (
              <>
                <Button variant="outline" asChild>
                  <a href={`/api/v1/finance/pnl/xlsx${query ? `?${query}` : ""}`}>
                    <FileSpreadsheet aria-hidden />
                    {t("pnl.excel")}
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href={`/print/pnl${query ? `?${query}` : ""}`} target="_blank" rel="noopener">
                    <Printer aria-hidden />
                    {t("pnl.pdf")}
                  </a>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="grid items-center gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {role !== "farmer" ? <FarmerFilter value={params.get("farmer")} onChange={(v) => setParam("farmer", v)} /> : null}
        <FarmFilter farmer={params.get("farmer")} value={params.get("farm")} onChange={(v) => setParam("farm", v)} />
        <CropSeasonRegion params={params} onChange={setParam} showRegion={role !== "farmer"} />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const p = new URLSearchParams(params.toString());
              PNL_FILTERS.forEach((k) => p.delete(k));
              const s = p.toString();
              router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
            }}
          >
            {tc("reset")}
          </Button>
        ) : null}
      </div>

      {report.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{t("pnl.loadError")}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("pnl.revenue")} icon={TrendingUp} value={data ? money(data.totals.revenue) : <Skeleton className="h-8 w-32" />} note={t("pnl.revenueNote")} />
        <StatCard label={t("pnl.expenses")} icon={TrendingDown} value={data ? money(data.totals.expenses) : <Skeleton className="h-8 w-32" />} note={t("pnl.expensesNote", { interest: money(data?.totals.interest ?? 0) })} />
        <StatCard
          label={data && data.totals.net < 0 ? t("pnl.loss") : t("pnl.profit")}
          icon={Wallet}
          tone={data ? (data.totals.net < 0 ? "danger" : "success") : undefined}
          value={data ? <span className={tone(data.totals.net)}>{money(data.totals.net)}</span> : <Skeleton className="h-8 w-32" />}
          note={t("pnl.profitNote")}
        />
        <StatCard
          label={t("pnl.margin")}
          value={data ? (data.totals.margin_pct === null ? "-" : `${format.number(data.totals.margin_pct, { maximumFractionDigits: 1 })}%`) : <Skeleton className="h-8 w-20" />}
          note={t("pnl.marginNote")}
        />
        <StatCard label={t("pnl.received")} icon={HandCoins} value={data ? money(data.totals.received) : <Skeleton className="h-8 w-32" />} note={t("pnl.receivedNote")} />
        <StatCard
          label={t("pnl.owed")}
          icon={HandCoins}
          tone={data && data.totals.owed > 0 ? "warning" : undefined}
          value={data ? money(data.totals.owed) : <Skeleton className="h-8 w-32" />}
          note={t("pnl.owedNote")}
        />
        <StatCard
          label={t("pnl.unsold")}
          icon={Package}
          value={data ? `${format.number(data.totals.unsold_kg, { maximumFractionDigits: 0 })} kg` : <Skeleton className="h-8 w-24" />}
          note={t("pnl.unsoldNote")}
        />
        <StatCard label={t("pnl.interest")} icon={Landmark} value={data ? money(data.totals.interest) : <Skeleton className="h-8 w-32" />} note={t("pnl.interestNote")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("pnl.trend")}</CardTitle>
          </CardHeader>
          <CardContent>{data ? <Trend months={data.months} /> : <Skeleton className="h-64 w-full" />}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("pnl.byCategory")}</CardTitle>
          </CardHeader>
          <CardContent>{data ? <Categories items={data.categories} total={data.totals.expenses} /> : <Skeleton className="h-64 w-full" />}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm">{t("pnl.breakdown")}</CardTitle>
          <Tabs value={dim} onValueChange={(v) => setDim(v as PnlDim)}>
            <TabsList>
              {PNL_DIMS.map((d) => (
                <TabsTrigger key={d} value={d}>
                  {t(`pnl.dims.${d}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          {data ? (
            <Breakdown lines={data.breakdown.filter((b) => b.dim === dim)} label={(l) => pnlLineLabel(l, sw, words)} />
          ) : (
            <Skeleton className="h-40 w-full" />
          )}
          {dim === "crop" || dim === "plot" ? <p className="mt-3 text-xs text-muted-foreground">{t("pnl.wholeFarmHint")}</p> : null}
        </CardContent>
      </Card>

      {data && data.stock.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("pnl.stockTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("fields.crop")}</TableHead>
                  <TableHead className="text-right">{t("pnl.remainingKg")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stock.map((s) => (
                  <TableRow key={s.crop ?? "none"}>
                    <TableCell>{(sw ? s.name_sw : s.name_en) ?? s.name_en ?? s.crop ?? words.unknown}</TableCell>
                    <TableCell className="text-right tabular-nums">{format.number(s.remaining_kg, { maximumFractionDigits: 0 })}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-3 text-xs text-muted-foreground">{t("pnl.unsoldNote")}</p>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

export function FarmerFilter({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const [picked, setPicked] = useState<FarmerOption | null>(null);
  // After a reload only the id is in the address: look the name up once.
  const known = useQuery({
    queryKey: ["pnl-farmer", value],
    enabled: Boolean(value) && picked?.id !== value,
    queryFn: async () => {
      const { data, error } = await createClient().from("farmers_list").select("id, farmer_code, full_name, village_name").eq("id", value ?? "").maybeSingle();
      if (error) throw error;
      return data as FarmerOption | null;
    },
  });
  const current = !value ? null : picked?.id === value ? picked : (known.data ?? null);
  return (
    <div className="min-w-0">
      <FarmerPicker
        value={current}
        onChange={(f) => {
          setPicked(f);
          onChange(f?.id ?? null);
        }}
      />
    </div>
  );
}

function FarmFilter({ farmer, value, onChange }: { farmer: string | null; value: string | null; onChange: (id: string | null) => void }) {
  const t = useTranslations("finance");
  const farms = useQuery({
    queryKey: ["pnl-farms", farmer],
    queryFn: async () => {
      let q = createClient().from("farm_plots").select("id, farm_code, name").is("deleted_at", null).order("farm_code").limit(200);
      if (farmer) q = q.eq("farmer_id", farmer);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
  const options = (farms.data ?? []).map((f) => ({ value: f.id, label: [f.farm_code, f.name].filter(Boolean).join(" ") }));
  if (!farmer && options.length > 50) return null;
  return <FilterSelect label={t("pnl.dims.farm")} value={value ?? undefined} onChange={(v) => onChange(v ?? null)} options={options} />;
}

function CropSeasonRegion({
  params,
  onChange,
  showRegion,
}: {
  params: URLSearchParams | ReturnType<typeof useSearchParams>;
  onChange: (key: (typeof PNL_FILTERS)[number], value: string | null) => void;
  showRegion: boolean;
}) {
  const t = useTranslations();
  const crops = useCropOptions();
  const seasons = useSeasons();
  const regions = useRegions();
  return (
    <>
      <FilterSelect label={t("finance.fields.crop")} value={params.get("crop") ?? undefined} onChange={(v) => onChange("crop", v ?? null)} options={crops} />
      <FilterSelect
        label={t("finance.fields.season")}
        value={params.get("season") ?? undefined}
        onChange={(v) => onChange("season", v ?? null)}
        options={(seasons.data ?? []).map((s) => ({ value: s, label: s }))}
      />
      {showRegion ? (
        <FilterSelect
          label={t("geo.region")}
          value={params.get("region") ?? undefined}
          onChange={(v) => onChange("region", v ?? null)}
          options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
        />
      ) : null}
    </>
  );
}

/** Revenue and expenses per month: two series, one shilling axis, legend and hover tooltip. */
function Trend({ months }: { months: PnlReport["months"] }) {
  const t = useTranslations("finance");
  const format = useFormatter();
  const money = useMoney();
  if (months.length === 0) return <EmptyChart />;
  const rows = months.map((m) => {
    const d = new Date(`${m.month}-01T12:00:00`);
    return { ...m, short: format.dateTime(d, { month: "short", year: "2-digit" }), long: format.dateTime(d, { month: "long", year: "numeric" }) };
  });
  const config = { revenue: { ...chartConfig.revenue, label: t("pnl.revenue") }, expenses: { ...chartConfig.expenses, label: t("pnl.expenses") } };
  return (
    <ChartContainer config={config} className="h-64 w-full">
      <BarChart data={rows} margin={{ left: 0, right: 8, top: 12, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="short" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={56}
          fontSize={12}
          tickFormatter={(v: number) => format.number(v, { notation: "compact", maximumFractionDigits: 1 })}
        />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={<ChartTooltipContent labelKey="long" formatter={(v, name) => (
          <div className="flex w-full justify-between gap-4">
            <span className="text-muted-foreground">{config[name as "revenue"]?.label}</span>
            <span className="font-medium tabular-nums">{money(Number(v))}</span>
          </div>
        )} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        <Bar dataKey="expenses" fill="var(--color-expenses)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

/** Expenses by main category, largest first, as labelled bars. */
function Categories({ items, total }: { items: PnlReport["categories"]; total: number }) {
  const t = useTranslations("finance");
  const sw = useLocale() === "sw";
  const money = useMoney();
  if (items.length === 0) return <EmptyChart />;
  const name = (c: PnlReport["categories"][number]) =>
    c.code === "loan_interest" ? t("pnl.loanInterest") : c.code === "uncategorised" ? t("pnl.uncategorised") : ((sw ? c.name_sw : c.name_en) ?? c.name_en ?? c.code ?? "");
  return (
    <ul className="space-y-3">
      {items.map((c) => {
        const pct = total > 0 ? (c.amount / total) * 100 : 0;
        return (
          <li key={c.code ?? "none"} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{name(c)}</span>
              <span className="whitespace-nowrap tabular-nums text-muted-foreground">
                {money(c.amount)} <span className="text-xs">({Math.round(pct)}%)</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted" title={`${name(c)}: ${money(c.amount)}`}>
              <div className="h-2 rounded-full bg-chart-4" style={{ width: `${Math.max(pct, 1)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Breakdown({ lines, label }: { lines: PnlReport["breakdown"]; label: (l: PnlReport["breakdown"][number]) => string }) {
  const t = useTranslations("finance");
  const money = useMoney();
  const format = useFormatter();
  if (lines.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{t("pnl.empty")}</p>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("pnl.line")}</TableHead>
            <TableHead className="text-right">{t("pnl.revenue")}</TableHead>
            <TableHead className="text-right">{t("pnl.received")}</TableHead>
            <TableHead className="text-right">{t("pnl.expenses")}</TableHead>
            <TableHead className="text-right">{t("pnl.net")}</TableHead>
            <TableHead className="text-right">{t("pnl.margin")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.key}>
              <TableCell className={cn(l.key === "none" || l.key.startsWith("whole") ? "text-muted-foreground" : "font-medium")}>{label(l)}</TableCell>
              <TableCell className="text-right tabular-nums whitespace-nowrap">{money(l.revenue)}</TableCell>
              <TableCell className="text-right tabular-nums whitespace-nowrap">{money(l.received)}</TableCell>
              <TableCell className="text-right tabular-nums whitespace-nowrap">{money(l.expenses)}</TableCell>
              <TableCell className={cn("text-right font-medium tabular-nums whitespace-nowrap", tone(l.net))}>{money(l.net)}</TableCell>
              <TableCell className="text-right tabular-nums">{l.margin_pct === null ? "-" : `${format.number(l.margin_pct, { maximumFractionDigits: 1 })}%`}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EmptyChart() {
  const t = useTranslations("finance");
  return <div className="flex h-full min-h-40 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">{t("pnl.empty")}</div>;
}
