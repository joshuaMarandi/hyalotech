"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HeaderTools } from "@/components/layout/page-context";
import { PERIODS, rangeFromParams, withRange, type Period } from "@/lib/date-range";
import { cn } from "@/lib/utils";

/**
 * The page's one date filter, shown in the top bar. Every card and table on
 * the page reads the same range from the address.
 */
export function DateRangeFilter({ defaultPeriod = "all" }: { defaultPeriod?: Period }) {
  return (
    <HeaderTools>
      <DateRangeButton defaultPeriod={defaultPeriod} />
    </HeaderTools>
  );
}

function DateRangeButton({ defaultPeriod }: { defaultPeriod: Period }) {
  const t = useTranslations("dateFilter");
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const range = rangeFromParams(params, defaultPeriod);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.period === "custom" ? (range.from ?? "") : "");
  const [to, setTo] = useState(range.period === "custom" ? (range.to ?? "") : "");

  const go = (choice: Parameters<typeof withRange>[1]) => {
    router.replace(`${pathname}${withRange(new URLSearchParams(params.toString()), choice)}`, { scroll: false });
    setOpen(false);
  };

  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00:00`), { day: "numeric", month: "short", year: "numeric" });
  const label =
    range.period === "all"
      ? t("periods.all")
      : range.period === "custom" || range.period === "month" || range.period === "year"
        ? [range.from ? day(range.from) : "", range.to ? day(range.to) : ""].filter(Boolean).join(" - ")
        : t(`periods.${range.period}`);

  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: format.dateTime(d, { month: "long", year: "numeric" }) };
  });
  const years = Array.from({ length: 6 }, (_, i) => String(now.getFullYear() - i));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 max-w-56 gap-1.5 bg-card px-2.5" aria-label={t("label", { range: label })}>
          <CalendarRange aria-hidden />
          <span className="hidden truncate text-xs sm:inline">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <ul className="grid grid-cols-2 gap-0.5 p-1.5">
          {PERIODS.map((p) => (
            <li key={p}>
              <button
                type="button"
                onClick={() => go({ period: p })}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                  range.period === p && "bg-accent font-medium",
                )}
              >
                {t(`periods.${p}`)}
                {range.period === p ? <Check className="size-3.5" aria-hidden /> : null}
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 border-t p-3">
          <Select value={range.period === "month" ? range.from?.slice(0, 7) : ""} onValueChange={(v) => go({ month: v })}>
            <SelectTrigger size="sm" className="w-full text-xs" aria-label={t("month")}>
              <SelectValue placeholder={t("month")} />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={range.period === "year" ? range.from?.slice(0, 4) : ""} onValueChange={(v) => go({ year: v })}>
            <SelectTrigger size="sm" className="w-full text-xs" aria-label={t("year")}>
              <SelectValue placeholder={t("year")} />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <form
          className="space-y-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (from || to) go({ from: from || undefined, to: to || undefined });
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="range-from" className="text-xs">
                {t("from")}
              </Label>
              <Input id="range-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="range-to" className="text-xs">
                {t("to")}
              </Label>
              <Input id="range-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-8 text-xs" />
            </div>
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={!from && !to}>
            {t("apply")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
