"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageSquareText, Phone, ShoppingCart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordTitle } from "@/components/layout/page-context";
import { useDay, useMoney } from "@/components/finance/shared";
import type { ListingRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { InquiryDialog, OrderDialog, SaveSupplierButton } from "./buyer-actions";
import { listingRef } from "./market-page";
import { inquiryTone, ListingFiles, useKg, Verified } from "./shared";

/** A listing as buyers see it: photos, every field, certificates, the supplier and what to do next. */
export function ListingDetail({ id }: { id: string }) {
  const t = useTranslations("produce");
  const sw = useLocale() === "sw";
  const kg = useKg();
  const day = useDay();
  const money = useMoney();
  const [inquire, setInquire] = useState(false);
  const [order, setOrder] = useState(false);

  const listing = useQuery({
    queryKey: ["listing-detail", id],
    queryFn: async () => {
      const { data, error } = await createClient().from("produce_listings_list").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as ListingRow | null;
    },
  });
  const inquiry = useQuery({
    queryKey: ["listing-detail", id, "my-inquiry"],
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("produce_inquiries_list")
        .select("id, status, reply, farmer_phone, created_at")
        .eq("listing_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (listing.isPending) return <Skeleton className="h-96 w-full" />;
  if (listing.error) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{listing.error.message}</p>;
  const l = listing.data;
  if (!l) return <p className="text-sm text-muted-foreground">{t("market.notFound")}</p>;
  const name = (sw ? l.crop_name_sw : l.crop_name_en) ?? l.crop_name_en ?? "";
  const ref = listingRef(l, sw);
  const available = Number(l.available_kg ?? 0) > 0;

  const rows: [string, React.ReactNode][] = [
    [t("fields.crop"), name],
    [t("fields.variety"), l.variety ?? "-"],
    [t("fields.availableKg"), kg(l.available_kg)],
    [t("fields.quantity"), `${l.quantity} ${t(`units.${l.unit as "kg"}`)}${l.weight_per_unit_kg ? ` (${l.weight_per_unit_kg} kg)` : ""}`],
    [t("fields.price"), l.price_tzs !== null ? `${money(l.price_tzs)} / ${t(`units.${l.unit as "kg"}`)}${l.price_negotiable ? ` · ${t("fields.negotiable")}` : ""}` : t("fields.negotiable")],
    [t("fields.availability"), `${t(`availabilities.${l.availability as "ready_now"}`)}${l.availability !== "ready_now" && l.available_from ? ` · ${day(l.available_from)}` : ""}`],
    [t("fields.harvestDate"), day(l.harvest_date) || "-"],
    [t("fields.location"), [l.ward_name, l.district_name, l.region_name].filter(Boolean).join(", ") || "-"],
    [
      t("fields.grade"),
      <span key="g" className="inline-flex flex-wrap items-center gap-2">
        {l.grade ? t(`grades.${l.grade as "A"}`) : "-"}
        <Verified show={Boolean(l.grade_verified_at)} label={t("verified")} />
      </span>,
    ],
    [
      t("fields.moisture"),
      <span key="m" className="inline-flex flex-wrap items-center gap-2">
        {l.moisture_pct !== null ? `${l.moisture_pct}%` : "-"}
        <Verified show={Boolean(l.moisture_verified_at)} label={t("verified")} />
      </span>,
    ],
    [t("fields.method"), l.production_method ? t(`methods.${l.production_method as "organic"}`) : "-"],
  ];

  return (
    <>
      <RecordTitle name={`${name} ${l.listing_code ?? ""}`} />
      <PageHeader
        title={name}
        actions={
          <>
            <Button variant="outline" disabled={inquiry.data?.status === "pending"} onClick={() => setInquire(true)}>
              <MessageSquareText aria-hidden />
              {inquiry.data?.status === "pending" ? t("market.inquirySent") : t("inquiry.send")}
            </Button>
            <Button disabled={!available} onClick={() => setOrder(true)}>
              <ShoppingCart aria-hidden />
              {t("order.place")}
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">{t("market.details")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {l.description ? <p className="text-sm">{l.description}</p> : null}
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("files.title")}</p>
              <ListingFiles listingId={id} canEdit={false} />
            </div>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("fields.supplier")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="font-medium">{l.farmer_name}</p>
                <p className="font-mono text-xs text-muted-foreground">{l.farmer_code}</p>
              </div>
              {l.farmer_verified ? <Verified show label={t("verifiedFarmer")} /> : <p className="text-xs text-muted-foreground">{t("market.notVerifiedFarmer")}</p>}
              <div className="flex flex-wrap gap-2">
                <SaveSupplierButton farmerId={l.farmer_id ?? ""} saved={Boolean(l.saved)} />
                <Button variant="link" size="sm" asChild>
                  <Link href={`/market?farmer=${l.farmer_id}`}>{t("market.moreFromSupplier")}</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("market.yourInquiry")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {inquiry.data ? (
                <>
                  <StatusBadge tone={inquiryTone[inquiry.data.status ?? ""] ?? "neutral"}>{t(`inquiryStatuses.${inquiry.data.status as "pending"}`)}</StatusBadge>
                  {inquiry.data.reply ? <p className="text-muted-foreground">{inquiry.data.reply}</p> : null}
                  {inquiry.data.farmer_phone ? (
                    <a href={`tel:${inquiry.data.farmer_phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 font-medium">
                      <Phone className="size-4" aria-hidden />
                      {inquiry.data.farmer_phone}
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("market.phoneHidden")}</p>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">{t("market.noInquiry")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      {inquire ? <InquiryDialog listing={ref} onClose={() => setInquire(false)} /> : null}
      {order ? <OrderDialog listing={ref} onClose={() => setOrder(false)} /> : null}
    </>
  );
}
