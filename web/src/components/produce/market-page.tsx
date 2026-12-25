"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, MapPin, MessageSquareText, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useDay, useMoney } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import type { ListingRow } from "@/lib/datasets";
import { escapeSearch } from "@/lib/list";
import { createClient } from "@/lib/supabase/client";
import { PRODUCE_AVAILABILITY, PRODUCE_GRADES } from "@/lib/validation";
import { InquiryDialog, pricePerKg, type ListingRef } from "./buyer-actions";
import { ListingPhoto, useKg, Verified } from "./shared";

const PAGE = 12;

/** Listing as the buyer actions need it. */
export function listingRef(l: ListingRow, sw: boolean): ListingRef {
  return {
    id: l.id ?? "",
    listing_code: l.listing_code,
    crop_name: (sw ? l.crop_name_sw : l.crop_name_en) ?? l.crop_name_en ?? "",
    available_kg: Number(l.available_kg ?? 0),
    price_per_kg: pricePerKg(l.price_tzs === null ? null : Number(l.price_tzs), l.unit, l.weight_per_unit_kg === null ? null : Number(l.weight_per_unit_kg)),
  };
}

/** Crop marketplace for buyers: pick a crop to see its listings, or search by crop, variety or place. */
export function MarketPage() {
  const t = useTranslations("produce");
  const tn = useTranslations("nav");
  const sw = useLocale() === "sw";
  const params = useSearchParams();
  const regions = useRegions();
  const [crop, setCrop] = useState<string | null>(params.get("crop"));
  const [q, setQ] = useState(params.get("q") ?? "");
  const [region, setRegion] = useState<string | undefined>();
  const [grade, setGrade] = useState<string | undefined>();
  const [availability, setAvailability] = useState<string | undefined>();
  const [page, setPage] = useState(0);
  const farmer = params.get("farmer");
  const search = useDeferredValue(q);

  // Crops with produce on offer, with how many listings each.
  const crops = useQuery({
    queryKey: ["market-crops"],
    queryFn: async () => {
      const { data, error } = await createClient().from("produce_listings_list").select("crop, crop_name_en, crop_name_sw").eq("status", "published").gt("available_kg", 0).limit(5000);
      if (error) throw error;
      const counts = new Map<string, { code: string; en: string; sw: string; n: number }>();
      for (const r of data) {
        const c = counts.get(r.crop ?? "") ?? { code: r.crop ?? "", en: r.crop_name_en ?? "", sw: r.crop_name_sw ?? "", n: 0 };
        c.n += 1;
        counts.set(c.code, c);
      }
      return [...counts.values()].sort((a, b) => b.n - a.n);
    },
  });

  const listings = useQuery({
    queryKey: ["market-listings", crop, search, region, grade, availability, farmer, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = createClient()
        .from("produce_listings_list")
        .select("*", { count: "exact" })
        .eq("status", "published")
        .gt("available_kg", 0)
        .order("created_at", { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (crop) query = query.eq("crop", crop);
      if (region) query = query.eq("region_id", Number(region));
      if (grade) query = query.eq("grade", grade);
      if (availability) query = query.eq("availability", availability);
      if (farmer) query = query.eq("farmer_id", farmer);
      const term = escapeSearch(search);
      if (term) {
        query = query.or(
          ["crop_name_en", "crop_name_sw", "variety", "region_name", "district_name", "ward_name", "farmer_name"].map((c) => `${c}.ilike.%${term}%`).join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: data as ListingRow[], count: count ?? 0 };
    },
  });

  const pages = Math.max(1, Math.ceil((listings.data?.count ?? 0) / PAGE));
  const reset = (fn: () => void) => {
    fn();
    setPage(0);
  };

  return (
    <>
      <PageHeader title={tn("cropMarketplace")} description={t("market.description")} />
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("fields.crop")}>
        <Button size="sm" variant={crop === null ? "default" : "outline"} className="rounded-full" onClick={() => reset(() => setCrop(null))}>
          {t("market.allCrops")}
        </Button>
        {(crops.data ?? []).map((c) => (
          <Button key={c.code} size="sm" variant={crop === c.code ? "default" : "outline"} className="rounded-full" onClick={() => reset(() => setCrop(c.code))}>
            {sw ? c.sw || c.en : c.en} <span className="tabular-nums opacity-70">{c.n}</span>
          </Button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => reset(() => setQ(e.target.value))} placeholder={t("market.searchPlaceholder")} className="pl-8" aria-label={t("market.searchPlaceholder")} />
        </div>
        <FilterSelect label={t("fields.region")} value={region} onChange={(v) => reset(() => setRegion(v))} options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))} />
        <FilterSelect label={t("fields.grade")} value={grade} onChange={(v) => reset(() => setGrade(v))} options={PRODUCE_GRADES.map((g) => ({ value: g, label: t(`grades.${g}`) }))} />
        <FilterSelect
          label={t("fields.availability")}
          value={availability}
          onChange={(v) => reset(() => setAvailability(v))}
          options={PRODUCE_AVAILABILITY.map((a) => ({ value: a, label: t(`availabilities.${a}`) }))}
        />
      </div>
      {farmer ? (
        <p className="text-sm text-muted-foreground">
          {t("market.oneSupplier")}{" "}
          <Link href="/market" className="underline underline-offset-2">
            {t("market.showAll")}
          </Link>
        </p>
      ) : null}
      {listings.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{listings.error.message}</p> : null}
      <ListingGrid rows={listings.data?.rows} loading={listings.isPending} />
      {(listings.data?.count ?? 0) > PAGE ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground tabular-nums">{t("market.pageOf", { page: page + 1, pages })}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              {t("market.previous")}
            </Button>
            <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              {t("market.next")}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Listing cards: photo, crop, quantity, place, harvest date, grade, verification, View details and Send inquiry. */
export function ListingGrid({ rows, loading, limit }: { rows: ListingRow[] | undefined; loading: boolean; limit?: number }) {
  const t = useTranslations("produce");
  const sw = useLocale() === "sw";
  const kg = useKg();
  const day = useDay();
  const money = useMoney();
  const [inquire, setInquire] = useState<ListingRef | null>(null);
  if (loading && !rows) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: limit ?? 6 }).map((_, i) => (
          <Skeleton key={i} className="h-80 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (!rows?.length) return <p className="py-10 text-center text-sm text-muted-foreground">{t("market.empty")}</p>;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((l) => {
          const name = (sw ? l.crop_name_sw : l.crop_name_en) ?? l.crop_name_en ?? "";
          return (
            <li key={l.id}>
              <Card className="h-full gap-0 overflow-hidden p-0">
                <ListingPhoto path={l.photo_path} alt={name} className="aspect-16/9 w-full" />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{[name, l.variety].filter(Boolean).join(" · ")}</h3>
                      <p className="text-lg font-semibold tabular-nums">{kg(l.available_kg)}</p>
                    </div>
                    <div className="text-right text-sm tabular-nums">
                      {l.price_tzs !== null ? (
                        <div className="font-medium whitespace-nowrap">
                          {money(l.price_tzs)} / {t(`units.${l.unit as "kg"}`)}
                        </div>
                      ) : null}
                      {l.price_negotiable ? <div className="text-xs text-muted-foreground">{t("fields.negotiable")}</div> : null}
                    </div>
                  </div>
                  <dl className="space-y-1 text-sm">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="size-3.5 shrink-0" aria-hidden />
                      <dt className="sr-only">{t("fields.location")}</dt>
                      <dd>{[l.ward_name, l.district_name, l.region_name].filter(Boolean).join(", ") || "-"}</dd>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <CalendarDays className="size-3.5 shrink-0" aria-hidden />
                      <dt className="sr-only">{t("fields.harvestDate")}</dt>
                      <dd>
                        {l.availability === "ready_now"
                          ? t("market.harvested", { date: day(l.harvest_date) || "-" })
                          : t("market.availableFrom", { kind: t(`availabilities.${l.availability as "future"}`), date: day(l.available_from) })}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span>
                      {t("fields.grade")}: {l.grade ? t(`grades.${l.grade as "A"}`) : "-"}
                    </span>
                    <Verified show={Boolean(l.grade_verified_at)} label={t("verifiedGrade")} />
                    <Verified show={l.farmer_verified} label={t("verifiedFarmer")} />
                  </div>
                  <div className="mt-auto flex gap-2 pt-1">
                    <Button variant="outline" size="sm" className="flex-1" asChild>
                      <Link href={`/market/listings/${l.id}`}>{t("market.viewDetails")}</Link>
                    </Button>
                    <Button size="sm" className="flex-1" disabled={l.my_inquiry_status === "pending"} onClick={() => setInquire(listingRef(l, sw))}>
                      <MessageSquareText aria-hidden />
                      {l.my_inquiry_status === "pending" ? t("market.inquirySent") : t("inquiry.send")}
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {inquire ? <InquiryDialog listing={inquire} onClose={() => setInquire(null)} /> : null}
    </>
  );
}
