"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { LocateFixed, Map as MapIcon, Phone, Store } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type CrudForm, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useSession } from "@/components/providers/session-provider";
import { num, str, txt } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import { dealersDataset, type DealerRow } from "@/lib/datasets";
import { scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { DealerPin } from "./dealers-map";
import { DEALER_STATUSES, dealerSchema } from "@/lib/validation";

const DealersMap = dynamic(() => import("./dealers-map").then((m) => m.DealersMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const col = createColumnHelper<typeof dataTableFeatures, DealerRow>();
export const statusTone: Record<string, StatusTone> = { active: "success", pending: "warning", suspended: "danger" };

/** Users with a given role, for linking a shop or institution to its account. */
export function useRoleUsers(role: string, enabled: boolean) {
  return useQuery({
    queryKey: ["role-users", role],
    enabled,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("profiles")
        .select("id, full_name, email, roles!inner(key)")
        .eq("roles.key", role)
        .is("deleted_at", null)
        .order("full_name");
      if (error) throw error;
      return data.map((p) => ({ value: p.id, label: p.email ? `${p.full_name} (${p.email})` : p.full_name }));
    },
  });
}

export function DealersPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const { permissions } = useSession();
  const isAdmin = scopeOf(permissions, "agro_dealers", "edit") === "all";
  const regions = useRegions();
  const router = useRouter();
  const [near, setNear] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const statuses = DEALER_STATUSES.map((s) => ({ value: s, label: t(`dealers.statuses.${s}`) }));

  const columns: DataTableColumn<DealerRow>[] = [
    col.accessor("business_name", {
      header: t("dealers.fields.name"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          <div className="font-mono text-xs text-muted-foreground">{c.row.original.dealer_code}</div>
        </div>
      ),
    }),
    col.accessor("region_name", {
      header: t("dealers.fields.location"),
      cell: (c) => (
        <div className="text-sm">
          <div>{[c.row.original.district_name, c.getValue()].filter(Boolean).join(", ")}</div>
          <div className="max-w-56 truncate text-xs text-muted-foreground">{c.row.original.address}</div>
        </div>
      ),
    }),
    col.accessor("phone", {
      header: t("dealers.fields.contact"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.row.original.contact_name}</div>
          {c.getValue() ? (
            <a href={`tel:${c.getValue()}`} className="text-xs text-figure underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>
              {c.getValue()}
            </a>
          ) : null}
        </div>
      ),
    }),
    col.accessor("product_count", { header: t("dealers.fields.products"), cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor("delivers", { header: t("dealers.fields.delivers"), cell: (c) => (c.getValue() ? t("common.yes") : t("common.no")) }),
    col.accessor("status", { header: t("dealers.fields.status"), cell: (c) => <StatusBadge tone={statusTone[c.getValue()] ?? "neutral"}>{t(`dealers.statuses.${c.getValue()}`)}</StatusBadge> }),
  ];

  const form = useDealerForm();

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.agroDealers")}
        prefix="dealers"
        icon={Store}
        module="agro_dealers"
        table="agro_dealers"
        dataset={dealersDataset}
        datasetKey="agro-dealers"
        columns={columns}
        sortable={["business_name", "region_name", "product_count"]}
        above={
          <div className="-mt-2 mb-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowMap(true)}>
              <MapIcon aria-hidden />
              {t("dealers.map.open")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setNear(true)}>
              <LocateFixed aria-hidden />
              {t("dealers.nearMe")}
            </Button>
          </div>
        }
        filters={[
          { key: "region", label: t("dealers.fields.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
          { key: "delivers", label: t("dealers.fields.delivers"), options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
          ...(isAdmin ? [{ key: "status", label: t("dealers.fields.status"), options: statuses }] : []),
        ]}
        form={form}
        onRowClick={(r) => r.id && router.push(`/marketplace/dealers/${r.id}`)}
      />
      <NearestDealersDialog open={near} onOpenChange={setNear} />
      <DealersMapDialog open={showMap} onOpenChange={setShowMap} />
    </>
  );
}

/** Every dealer the user can see that has a location, on one map. */
function DealersMapDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations() as unknown as Translate;
  const router = useRouter();
  const q = useQuery({
    queryKey: ["dealers-map"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("agro_dealers_list")
        .select("id, business_name, contact_name, phone, status, lat, lng")
        .not("lat", "is", null)
        .not("lng", "is", null)
        .order("business_name")
        .limit(2000);
      if (error) throw error;
      return data;
    },
  });
  const pins: DealerPin[] = (q.data ?? []).flatMap((d) =>
    d.id && d.lat !== null && d.lng !== null
      ? [
          {
            id: d.id,
            name: d.business_name ?? "",
            contact: d.contact_name,
            phone: d.phone,
            status: d.status ?? "active",
            statusLabel: t(`dealers.statuses.${d.status ?? "active"}`),
            lat: d.lat,
            lng: d.lng,
          },
        ]
      : [],
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[min(96vw,72rem)]">
        <DialogHeader>
          <DialogTitle>{t("dealers.map.title")}</DialogTitle>
          <DialogDescription>{q.data ? t("dealers.map.count", { n: pins.length }) : t("dealers.map.hint")}</DialogDescription>
        </DialogHeader>
        <div className="h-[min(70svh,40rem)] overflow-hidden rounded-lg border">
          {q.isError ? (
            <p className="p-4 text-sm text-danger">{t("dealers.map.failed")}</p>
          ) : q.isPending ? (
            <Skeleton className="h-full w-full" />
          ) : (
            <DealersMap
              pins={pins}
              ariaLabel={t("dealers.map.title")}
              labels={{ contact: t("dealers.fields.contact"), status: t("dealers.fields.status"), open: t("dealers.map.details") }}
              onOpen={(id) => {
                onOpenChange(false);
                router.push(`/marketplace/dealers/${id}`);
              }}
            />
          )}
        </div>
        {q.data && !pins.length ? <p className="text-sm text-muted-foreground">{t("dealers.map.none")}</p> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Active dealers nearest to the device's position (FR-FIN-08). */
function NearestDealersDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const locate = () => {
    setError(null);
    if (!navigator.geolocation) return setError(t("dealers.noLocation"));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      () => {
        setLocating(false);
        setError(t("dealers.noLocation"));
      },
      { enableHighAccuracy: false, timeout: 15000 },
    );
  };

  const results = useQuery({
    queryKey: ["dealers-near", pos],
    enabled: Boolean(pos),
    queryFn: async () => {
      const { data, error: e } = await createClient().rpc("dealers_near", { p_lat: pos!.lat, p_lng: pos!.lng, p_limit: 20 });
      if (e) throw e;
      return data;
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dealers.nearTitle")}</DialogTitle>
          <DialogDescription>{t("dealers.nearDescription")}</DialogDescription>
        </DialogHeader>
        {!pos ? (
          <div className="flex flex-col items-start gap-2">
            <Button onClick={locate} disabled={locating}>
              {locating ? <Spinner /> : <LocateFixed aria-hidden />}
              {t("dealers.useMyLocation")}
            </Button>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
        ) : results.isLoading ? (
          <Spinner />
        ) : results.data?.length ? (
          <ul className="divide-y rounded-lg border text-sm">
            {results.data.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{d.business_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{[d.address, d.region_name].filter(Boolean).join(", ")}</div>
                </div>
                <div className="text-right">
                  <div className="font-medium tabular-nums">{t("dealers.km", { km: format.number(Number(d.distance_km), { maximumFractionDigits: 1 }) })}</div>
                  {d.delivers ? <div className="text-xs text-muted-foreground">{t("dealers.delivers")}</div> : null}
                </div>
                {d.phone ? (
                  <Button variant="ghost" size="icon-sm" asChild>
                    <a href={`tel:${d.phone}`} aria-label={t("dealers.call", { name: d.business_name ?? "" })}>
                      <Phone aria-hidden />
                    </a>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("dealers.noneNear")}</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The dealer form, shared by the list and the dealer page. */
export function useDealerForm(): CrudForm<DealerRow> {
  const t = useTranslations() as unknown as Translate;
  const { permissions } = useSession();
  const isAdmin = scopeOf(permissions, "agro_dealers", "edit") === "all";
  const owners = useRoleUsers("agro_dealer", isAdmin);
  const statuses = DEALER_STATUSES.map((s) => ({ value: s, label: t(`dealers.statuses.${s}`) }));

  const fields: FieldSpec[] = [
    { name: "business_name", label: t("dealers.fields.name"), type: "text", required: true, span: "full" },
    ...(isAdmin
      ? ([
          { name: "owner_profile_id", label: t("dealers.fields.owner"), type: "select", options: owners.data ?? [], allowNone: t("dealers.noOwner"), hint: t("dealers.ownerHint") },
          { name: "status", label: t("dealers.fields.status"), type: "select", options: statuses, required: true },
        ] as FieldSpec[])
      : []),
    { name: "contact_name", label: t("dealers.fields.contact"), type: "text", span: "third" },
    { name: "phone", label: t("dealers.fields.phone"), type: "tel", span: "third" },
    { name: "email", label: t("dealers.fields.email"), type: "email", span: "third" },
    { name: "region_id", label: t("dealers.fields.region"), type: "location", depth: "district", districtField: "district_id" },
    { name: "district_id", label: t("dealers.fields.district"), type: "hidden" },
    { name: "address", label: t("dealers.fields.address"), type: "text", span: "full" },
    {
      name: "lat",
      label: t("dealers.fields.location"),
      type: "point",
      lngField: "lng",
      accuracyField: "gps_accuracy_m",
      sourceField: "location_source",
      regionField: "region_id",
      districtField: "district_id",
      help: t("dealers.locationHelp"),
      span: "full",
    },
    { name: "lng", label: "", type: "hidden" },
    { name: "gps_accuracy_m", label: "", type: "hidden" },
    { name: "location_source", label: "", type: "hidden" },
    { name: "licence_no", label: t("dealers.fields.licence"), type: "text", span: "third" },
    { name: "delivers", label: t("dealers.fields.deliversLong"), type: "switch", span: "full" },
    { name: "notes", label: t("dealers.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];

  return {
    wide: true,
    fields,
    schema: dealerSchema,
    toValues: (r) => ({
      business_name: r?.business_name ?? "",
      owner_profile_id: r?.owner_profile_id ?? "",
      contact_name: r?.contact_name ?? "",
      phone: r?.phone ?? "",
      email: r?.email ?? "",
      licence_no: r?.licence_no ?? "",
      region_id: r?.region_id ? String(r.region_id) : "",
      district_id: r?.district_id ? String(r.district_id) : "",
      address: r?.address ?? "",
      lat: str(r?.lat),
      lng: str(r?.lng),
      gps_accuracy_m: str(r?.gps_accuracy_m),
      location_source: r?.location_source ?? "",
      delivers: Boolean(r?.delivers),
      status: r?.status ?? "active",
      notes: r?.notes ?? "",
    }),
    toRow: (v, r) => ({
      business_name: txt(v.business_name),
      ...(isAdmin ? { owner_profile_id: txt(v.owner_profile_id), status: v.status } : { owner_profile_id: r?.owner_profile_id ?? null, status: r?.status ?? "active" }),
      contact_name: txt(v.contact_name),
      phone: txt(v.phone),
      email: txt(v.email),
      licence_no: txt(v.licence_no),
      region_id: num(v.region_id),
      district_id: num(v.district_id),
      address: txt(v.address),
      lat: num(v.lat),
      lng: num(v.lng),
      gps_accuracy_m: v.lat === "" ? null : num(v.gps_accuracy_m),
      location_source: v.lat === "" ? null : (txt(v.location_source) as "gps" | "map" | "address" | null),
      delivers: Boolean(v.delivers),
      notes: txt(v.notes),
      // Set by the database; present only for the insert type.
      dealer_code: r?.dealer_code ?? "",
    }),
  };
}
