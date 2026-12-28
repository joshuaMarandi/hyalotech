"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { List, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { useListState } from "@/components/shared/data-table/use-list";
import { usePeopleLandDialogs } from "@/components/farmers/use-people-land-dialogs";
import type { FarmMapPoint, SamplePoint } from "@/components/map/farm-map-view";
import { useLiveWalks } from "@/components/map/use-live-walks";
import { LiveWalksPanel } from "./live-walks-panel";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops, useOfficerOptions, useRegions } from "@/hooks/use-reference";
import { farmsDataset } from "@/lib/datasets";
import { isPolygon } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import { useFormatArea } from "@/components/shared/area-value";

const FarmMapView = dynamic(() => import("@/components/map/farm-map-view").then((m) => m.FarmMapView), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-lg" />,
});

/** Upper bound for one map load; the summary says when it is reached. */
const MAP_LIMIT = 10000;

export function FarmMapPage() {
  const t = useTranslations();
  const formatArea = useFormatArea();
  const cropName = useCropNames();
  const canSeeOfficers = useCan("field_officers", "view");
  const { state, setFilter, reset } = useListState(farmsDataset as never);
  const { actions, dialogs } = usePeopleLandDialogs();
  const regions = useRegions();
  const crops = useCrops();
  const officers = useOfficerOptions(canSeeOfficers);
  const { region, crop, officer } = state.filters;
  const live = useLiveWalks();
  const [focusWalk, setFocusWalk] = useState<{ id: string } | null>(null);

  const query = useQuery({
    queryKey: ["farm-map", region, crop, officer],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = createClient()
        .from("farm_plots_list")
        .select("id, farm_code, farmer_name, crop, size_ha, lat, lng, boundary", { count: "exact" })
        .is("deleted_at", null)
        .not("lat", "is", null)
        .not("lng", "is", null);
      if (region) q = q.eq("region_id", Number(region));
      if (crop) q = q.eq("crop", crop);
      if (officer) q = q.contains("officer_ids", [officer]);
      const { data, error, count } = await q.order("farm_code").limit(MAP_LIMIT);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });

  const farms = useMemo<FarmMapPoint[]>(
    () =>
      (query.data?.rows ?? []).map((r) => ({
        id: r.id ?? "",
        farm_code: r.farm_code ?? "",
        farmer_name: r.farmer_name ?? "",
        crop_label: cropName(r.crop),
        size_label: formatArea(Number(r.size_ha ?? 0) * 10000),
        lat: Number(r.lat),
        lng: Number(r.lng),
        boundary: isPolygon(r.boundary) ? r.boundary : null,
      })),
    [query.data, cropName, formatArea],
  );

  const canSeeSamples = useCan("soil_samples", "view");
  const [showSamples, setShowSamples] = useState(false);
  const farmIds = useMemo(() => new Set(farms.map((f) => f.id)), [farms]);
  const samples = useQuery({
    queryKey: ["farm-map-samples"],
    enabled: canSeeSamples && showSamples,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("soil_sample_points")
        .select("lat, lng, position, label, soil_samples!inner(sample_code, farm_id, deleted_at)")
        .is("soil_samples.deleted_at", null)
        .limit(MAP_LIMIT);
      if (error) throw error;
      return data;
    },
  });
  const samplePoints = useMemo<SamplePoint[]>(
    () =>
      showSamples
        ? (samples.data ?? [])
            .filter((p) => farmIds.has(p.soil_samples.farm_id))
            .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng), title: `${p.soil_samples.sample_code} - ${p.position}${p.label ? ` (${p.label})` : ""}` }))
        : [],
    [samples.data, farmIds, showSamples],
  );

  const filtered = Boolean(region || crop || officer);
  const withBoundary = farms.filter((f) => f.boundary).length;

  return (
    <div className="flex h-[calc(100svh-7rem)] min-h-[32rem] flex-col gap-4">
      <PageHeader
        title={t("nav.farmMap")}
        description={t("farmMap.description")}
        actions={
          <Button variant="outline" asChild>
            <Link href="/farms">
              <List aria-hidden />
              {t("farmMap.viewList")}
            </Link>
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("geo.region")}
          value={region}
          onChange={(v) => setFilter("region", v)}
          options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
        />
        <FilterSelect label={t("farms.fields.crop")} value={crop} onChange={(v) => setFilter("crop", v)} options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))} />
        {canSeeOfficers ? (
          <FilterSelect label={t("farmers.fields.officer")} value={officer} onChange={(v) => setFilter("officer", v)} options={officers.data ?? []} className="w-44" />
        ) : null}
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={reset}>
            {t("table.reset")}
          </Button>
        ) : null}
        {canSeeSamples ? (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={showSamples} onCheckedChange={setShowSamples} />
            {t("farmMap.showSamples")}
          </label>
        ) : null}
        <div className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          {query.isFetching ? <Spinner /> : null}
          {query.data ? <Badge variant="neutral">{t("farmMap.shown", { count: farms.length })}</Badge> : null}
          {query.data ? (
            <Badge variant={withBoundary < farms.length ? "warning" : "neutral"}>{t("farmMap.withBoundary", { mapped: withBoundary, total: farms.length })}</Badge>
          ) : null}
        </div>
      </div>
      {query.data && query.data.total > MAP_LIMIT ? (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>{t("farmMap.limited", { shown: MAP_LIMIT, total: query.data.total })}</AlertDescription>
        </Alert>
      ) : null}
      <LiveWalksPanel walks={live.walks} onShow={(id) => setFocusWalk({ id })} />
      {query.isError ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertDescription>{t("table.loadError")}</AlertDescription>
        </Alert>
      ) : null}
      <div className="min-h-0 flex-1">
        <FarmMapView farms={farms} ariaLabel={t("nav.farmMap")} openLabel={t("farmMap.openFarm")}
          noBoundaryLabel={t("farmMap.noBoundary")} onOpenFarm={actions.viewFarm} walks={live.walks} focusWalk={focusWalk} samplePoints={samplePoints} />
      </div>
      <p className="text-xs text-muted-foreground">{t("farmMap.hint")}</p>
      {dialogs}
    </div>
  );
}
