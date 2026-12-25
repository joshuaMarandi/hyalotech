"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { MessageSquareText, Pencil, RefreshCw, ShoppingCart, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordTitle } from "@/components/layout/page-context";
import { RecordFormDialog } from "@/components/shared/crud/record-form-dialog";
import { FarmerCell, useDay, useMoney } from "@/components/finance/shared";
import type { PurchaseRequestRow, RequestMatchRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { InquiryDialog, OrderDialog, pricePerKg, type ListingRef } from "./buyer-actions";
import { MatchedBar, useRequestForm } from "./requests-page";
import { requestTone, useKg, Verified } from "./shared";

/** One purchase request with its ranked matches. Several farmers can make up the amount. */
export function RequestDetail({ id, side }: { id: string; side: "buyer" | "staff" }) {
  const t = useTranslations("produce");
  const tc = useTranslations("common");
  const day = useDay();
  const kg = useKg();
  const money = useMoney();
  const format = useFormatter();
  const qc = useQueryClient();
  const form = useRequestForm();
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [inquire, setInquire] = useState<ListingRef | null>(null);
  const [order, setOrder] = useState<{ listing: ListingRef; kg: number } | null>(null);
  const [pending, start] = useTransition();

  const request = useQuery({
    queryKey: ["purchase-request", id],
    queryFn: async () => {
      const { data, error } = await createClient().from("purchase_requests_list").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as PurchaseRequestRow | null;
    },
  });
  const matches = useQuery({
    queryKey: ["request-matches", id],
    queryFn: async () => {
      const { data, error } = await createClient().from("request_matches_list").select("*").eq("request_id", id).order("rank");
      if (error) throw error;
      return data as RequestMatchRow[];
    },
  });

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["purchase-request", id] });
    void qc.invalidateQueries({ queryKey: ["request-matches", id] });
    void qc.invalidateQueries({ queryKey: ["list"] });
  };
  const rematch = () =>
    start(async () => {
      const { error } = await createClient().rpc("rematch_purchase_request", { p_request: id });
      if (error) toast.error(error.message);
      else {
        toast.success(t("request.rematched"));
        reload();
      }
    });
  const close = () =>
    start(async () => {
      const { error } = await createClient().from("purchase_requests").update({ status: "closed" }).eq("id", id);
      if (error) toast.error(error.message);
      else {
        toast.success(t("request.closed"));
        setClosing(false);
        reload();
      }
    });

  if (request.isPending) return <Skeleton className="h-64 w-full" />;
  if (request.error) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{request.error.message}</p>;
  const r = request.data;
  if (!r) return <p className="text-sm text-muted-foreground">{t("request.notFound")}</p>;
  const mine = side === "buyer";
  const open = r.status === "open";
  const ref = (m: RequestMatchRow): ListingRef => ({
    id: m.listing_id ?? "",
    listing_code: m.listing_code,
    crop_name: r.crop_name_en ?? "",
    available_kg: Number(m.available_kg),
    price_per_kg: pricePerKg(m.price_tzs === null ? null : Number(m.price_tzs), m.unit, m.weight_per_unit_kg === null ? null : Number(m.weight_per_unit_kg)),
  });

  const details: [string, React.ReactNode][] = [
    [t("fields.crop"), [r.crop_name_en, r.variety].filter(Boolean).join(" · ")],
    [t("fields.quantity"), kg(r.quantity_kg)],
    [t("fields.quality"), r.grade ? t(`grades.${r.grade as "A"}`) : t("anyGrade")],
    [t("fields.maxMoisture"), r.max_moisture_pct !== null ? `${r.max_moisture_pct}%` : "-"],
    [t("fields.sourcing"), r.source_region_names ?? t("anyRegion")],
    [t("fields.deliveryLocation"), r.delivery_location ?? "-"],
    [t("fields.deliveryPeriod"), [day(r.delivery_from), day(r.delivery_to)].filter(Boolean).join(" - ") || "-"],
    [t("fields.pricePerKg"), r.price_tzs_per_kg !== null ? money(r.price_tzs_per_kg) : t("fields.negotiable")],
    [t("fields.buyerType"), r.buyer_type ? t(`buyerTypes.${r.buyer_type as "local"}`) : "-"],
    ...(side === "staff" ? ([[t("fields.buyer"), r.buyer_name]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <>
      <RecordTitle name={r.request_code} />
      <PageHeader
        title={r.request_code ?? ""}
        actions={
          mine ? (
            <>
              <Button variant="outline" onClick={rematch} disabled={pending || !open}>
                <RefreshCw aria-hidden />
                {t("request.rematch")}
              </Button>
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                {tc("edit")}
              </Button>
              {open ? (
                <Button variant="outline" onClick={() => setClosing(true)}>
                  <XCircle aria-hidden />
                  {t("request.close")}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <CardTitle className="text-sm">{t("request.details")}</CardTitle>
            <StatusBadge tone={requestTone[r.status ?? ""] ?? "neutral"}>{t(`requestStatuses.${r.status as "open"}`)}</StatusBadge>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {r.notes ? <p className="mt-4 text-sm text-muted-foreground">{r.notes}</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("request.coverage")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-2xl font-semibold tabular-nums">
              {kg(r.matched_kg)} <span className="text-sm font-normal text-muted-foreground">/ {kg(r.quantity_kg)}</span>
            </p>
            <MatchedBar matched={Number(r.matched_kg)} requested={Number(r.quantity_kg)} />
            <p className="text-xs text-muted-foreground">{t("request.coverageNote", { count: Number(r.match_count ?? 0) })}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("request.matches")}</CardTitle>
        </CardHeader>
        <CardContent>
          {matches.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : matches.error ? (
            <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{matches.error.message}</p>
          ) : matches.data.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{open ? t("request.noMatches") : t("request.notOpen")}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>{t("fields.supplier")}</TableHead>
                    <TableHead>{t("fields.grade")}</TableHead>
                    <TableHead>{t("fields.availability")}</TableHead>
                    <TableHead className="text-right">{t("fields.availableKg")}</TableHead>
                    <TableHead className="text-right">{t("fields.matchedKg")}</TableHead>
                    <TableHead className="text-right">{t("fields.score")}</TableHead>
                    {mine ? <TableHead className="sr-only">{tc("actions")}</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matches.data.map((m) => (
                    <TableRow key={m.listing_id}>
                      <TableCell className="tabular-nums">{m.rank}</TableCell>
                      <TableCell>
                        <FarmerCell name={m.farmer_name} code={m.farmer_code} />
                        <div className="text-xs text-muted-foreground">{[m.region_name, m.district_name].filter(Boolean).join(", ")}</div>
                        <Verified show={m.farmer_verified} label={t("verifiedFarmer")} />
                      </TableCell>
                      <TableCell className="text-sm">
                        <div>{m.grade ? t(`grades.${m.grade as "A"}`) : "-"}</div>
                        <Verified show={m.grade_verified} label={t("verified")} />
                        {m.moisture_pct !== null ? <div className="text-xs text-muted-foreground">{t("moistureShort", { pct: m.moisture_pct })}</div> : null}
                      </TableCell>
                      <TableCell className="text-sm">
                        {t(`availabilities.${m.availability as "ready_now"}`)}
                        {m.availability !== "ready_now" && m.available_from ? <div className="text-xs text-muted-foreground">{day(m.available_from)}</div> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{kg(m.available_kg)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{Number(m.matched_kg) > 0 ? kg(m.matched_kg) : "-"}</TableCell>
                      <TableCell className="text-right tabular-nums" title={reasonText(m, t)}>
                        {format.number(Number(m.score), { maximumFractionDigits: 0 })}
                      </TableCell>
                      {mine ? (
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon-sm" aria-label={t("inquiry.send")} onClick={() => setInquire(ref(m))}>
                              <MessageSquareText aria-hidden />
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label={t("order.place")} onClick={() => setOrder({ listing: ref(m), kg: Number(m.matched_kg) || Number(m.available_kg) })}>
                              <ShoppingCart aria-hidden />
                            </Button>
                            <Button variant="link" size="sm" asChild>
                              <Link href={`/market/listings/${m.listing_id}`}>{tc("view")}</Link>
                            </Button>
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-3 text-xs text-muted-foreground">{t("request.scoreNote")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {mine ? (
        <RecordFormDialog
          open={editing}
          onOpenChange={setEditing}
          title={t("request.editTitle")}
          description={t("request.formDescription")}
          fields={form.fields}
          schema={form.schema}
          defaults={form.toValues(r)}
          editing
          wide
          onSave={async (values) => {
            const { error } = await createClient().from("purchase_requests").update(form.toRow(values, r) as never).eq("id", id);
            if (error) return error.message;
            toast.success(t("request.updated"));
            reload();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title={t("request.closeTitle")}
        description={t("request.closeText")}
        confirmLabel={t("request.close")}
        pending={pending}
        onConfirm={close}
      />
      {inquire ? <InquiryDialog listing={inquire} onClose={() => setInquire(null)} /> : null}
      {order ? <OrderDialog listing={order.listing} quantityKg={order.kg} requestId={id} onClose={() => setOrder(null)} /> : null}
    </>
  );
}

function reasonText(m: RequestMatchRow, t: ReturnType<typeof useTranslations<"produce">>): string {
  const r = (m.reasons ?? {}) as Record<string, number>;
  return (["grade", "moisture", "region", "quantity", "timing", "verified"] as const).map((k) => `${t(`scoreParts.${k}`)}: ${r[k] ?? 0}`).join(", ");
}
