"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { Map as MapLibreMap } from "maplibre-gl";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { NDVI_LEGEND } from "@/lib/imagery/legend";
import { cn } from "@/lib/utils";

type Mode = "off" | "true_color" | "ndvi";
type Scene = { date: string; cloud: number };
type ScenesResponse = {
  enabled: boolean;
  scenes?: Scene[];
  pick?: (Scene & { recent: boolean }) | null;
  settings?: { max_cloud: number; recent_days: number };
};
type Box = [number, number, number, number];

const SOURCE = "recent-imagery";
const LAYER = "recent-imagery";
const MIN_ZOOM = 10;

/** The area to search: the view, cut to 1 degree around its centre, rounded so small moves reuse the answer. */
function viewBox(map: MapLibreMap): Box {
  const b = map.getBounds();
  const c = map.getCenter();
  const half = (span: number) => Math.min(0.5, span / 2);
  const hw = half(b.getEast() - b.getWest());
  const hh = half(b.getNorth() - b.getSouth());
  const r = (n: number) => Math.round(n * 20) / 20;
  return [r(c.lng - hw), r(c.lat - hh), r(c.lng + hw), r(c.lat + hh)];
}
const inside = (box: Box, lng: number, lat: number) => lng >= box[0] && lng <= box[2] && lat >= box[1] && lat <= box[3];

/**
 * "Recent imagery" on a map: the latest clear Sentinel-2 image, or its NDVI
 * (crop health), drawn under the farm shapes. Always shows the image date
 * and cloud cover; satellites pass every few days, so it is never "live".
 */
export function ImageryControl({ map }: { map: MapLibreMap }) {
  const t = useTranslations("map.imagery");
  const fmt = useFormatter();
  const [mode, setMode] = useState<Mode>("off");
  const [chosen, setChosen] = useState<string | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [zoom, setZoom] = useState(() => map.getZoom());

  // Follow the view: zoom for the "zoom in" note, and a new search when the
  // centre leaves the area already searched.
  useEffect(() => {
    const onMove = () => {
      setZoom(map.getZoom());
      if (mode === "off") return;
      const c = map.getCenter();
      setBox((old) => (old && inside(old, c.lng, c.lat) ? old : viewBox(map)));
    };
    map.on("moveend", onMove);
    return () => {
      map.off("moveend", onMove);
    };
  }, [map, mode]);

  const q = useQuery({
    queryKey: ["imagery-scenes", box],
    enabled: mode !== "off" && box !== null && zoom >= MIN_ZOOM - 2,
    staleTime: 3600_000,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/v1/imagery/scenes?bbox=${box!.join(",")}`);
      const body = (await res.json().catch(() => null)) as { data?: ScenesResponse } | null;
      if (!res.ok || !body?.data) throw new Error("scenes");
      return body.data;
    },
  });
  const scenes = q.data?.scenes ?? [];
  const pick = q.data?.pick ?? null;
  const date = chosen && scenes.some((s) => s.date === chosen) ? chosen : (pick?.date ?? null);
  const scene = scenes.find((s) => s.date === date) ?? null;

  // Draw the chosen image under the farm shapes and the place names.
  useEffect(() => {
    const remove = () => {
      if (map.getLayer(LAYER)) map.removeLayer(LAYER);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
    remove();
    if (mode === "off" || !date) return;
    map.addSource(SOURCE, {
      type: "raster",
      tiles: [`${window.location.origin}/api/v1/imagery/tiles/${mode}/${date}/{z}/{x}/{y}`],
      tileSize: 256,
      minzoom: MIN_ZOOM,
      maxzoom: 14,
      attribution: "Contains modified Copernicus Sentinel data",
    });
    map.addLayer({ id: LAYER, type: "raster", source: SOURCE, minzoom: MIN_ZOOM }, map.getLayer("satellite-labels") ? "satellite-labels" : undefined);
    return () => {
      // The map may already be gone when the page closes.
      try {
        remove();
      } catch {
        /* removed with the map */
      }
    };
  }, [map, mode, date]);

  const pickMode = (v: string) => {
    const next = (v || "off") as Mode;
    setMode(next);
    if (next !== "off" && !box) setBox(viewBox(map));
  };

  const day = (d: string) => fmt.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "short", year: "numeric" });
  const recentDays = q.data?.settings?.recent_days ?? 30;
  const maxCloud = q.data?.settings?.max_cloud ?? 20;

  let status: string | null = null;
  if (mode !== "off") {
    if (zoom < MIN_ZOOM) status = t("zoomIn");
    else if (q.isPending) status = t("loading");
    else if (q.isError) status = t("failed");
    else if (q.data && !q.data.enabled) status = t("notSetUp");
    else if (!scenes.length) status = t("none");
  }

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-pressed={mode !== "off"}
            className={cn(
              "absolute top-12 left-2.5 z-10 inline-flex h-8 items-center gap-1.5 rounded-md border bg-card/95 px-2.5 text-xs font-medium text-foreground shadow-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              mode !== "off" && "border-brand-accent text-brand-accent",
            )}
          >
            <Layers className="size-4" aria-hidden />
            {mode === "ndvi" ? t("ndvi") : t("recent")}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 space-y-3">
          <div className="space-y-1.5">
            <Label>{t("layer")}</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={pickMode} className="w-full">
              <ToggleGroupItem value="off" className="flex-1">
                {t("off")}
              </ToggleGroupItem>
              <ToggleGroupItem value="true_color" className="flex-1">
                {t("recent")}
              </ToggleGroupItem>
              <ToggleGroupItem value="ndvi" className="flex-1">
                {t("ndviShort")}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {mode !== "off" && scenes.length ? (
            <div className="space-y-1.5">
              <Label htmlFor="imagery-date">{t("date")}</Label>
              <Select value={date ?? undefined} onValueChange={setChosen}>
                <SelectTrigger id="imagery-date" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {scenes.map((s) => (
                    <SelectItem key={s.date} value={s.date}>
                      {t("dateOption", { date: day(s.date), cloud: s.cloud })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t("dateHint", { cloud: maxCloud })}</p>
            </div>
          ) : null}
          {status ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              {q.isFetching ? <Spinner /> : null}
              {status}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{t("about")}</p>
        </PopoverContent>
      </Popover>

      {mode !== "off" ? (
        <div className="pointer-events-none absolute right-2.5 bottom-8 z-10 max-w-[18rem] space-y-1.5 rounded-md border bg-card/95 px-2.5 py-2 text-xs shadow-sm">
          {scene ? (
            <>
              <p className="font-medium">
                {pick && scene.date === pick.date && pick.recent && scene.cloud <= maxCloud
                  ? t("latestClear", { date: day(scene.date) })
                  : t("imageOf", { date: day(scene.date) })}
              </p>
              <p className="text-muted-foreground">{t("cloud", { cloud: scene.cloud })}</p>
              {pick && scene.date === pick.date && !pick.recent ? <p className="text-warning">{t("noRecent", { days: recentDays })}</p> : null}
              {zoom < MIN_ZOOM ? <p className="text-muted-foreground">{t("zoomIn")}</p> : null}
            </>
          ) : (
            <p className="text-muted-foreground">{status}</p>
          )}
          {mode === "ndvi" && scene ? (
            <div>
              <div className="flex overflow-hidden rounded-sm" aria-hidden>
                {NDVI_LEGEND.map((s) => (
                  <span key={s.from} className="h-2 flex-1" style={{ backgroundColor: s.color }} />
                ))}
              </div>
              <div className="mt-0.5 flex justify-between text-muted-foreground">
                <span>{t("low")}</span>
                <span>{t("high")}</span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
