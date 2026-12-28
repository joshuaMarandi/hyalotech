"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { type Map as MapLibreMap } from "maplibre-gl";
import { LocateFixed, MapPin, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { round6 } from "@/lib/geo";
import { BaseMap, MAP_COLORS } from "./base-map";
import { GPS_GOOD_ACCURACY_M, useGpsFix } from "./use-gps-fix";

export type PickedPoint = { lat: number; lng: number; accuracy: number | null; source: "gps" | "map" | "address" };
type Place = { label: string; lat: number; lng: number };

/** Tanzania's mainland and islands, roughly; points outside are refused. */
const inTanzania = (lat: number, lng: number) => lat >= -12.5 && lat <= -0.5 && lng >= 29 && lng <= 41;

/**
 * Takes one point three ways: the device GPS (with its accuracy), a pin
 * dropped on the satellite map, or an address search. The map always shows
 * the point so it can be checked and moved.
 */
export function PointPickerDialog({
  open,
  onOpenChange,
  initial,
  focus,
  onPick,
  title,
  hint,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: PickedPoint | null;
  focus?: { lat: number; lng: number; zoom: number } | null;
  onPick: (p: PickedPoint) => void;
  title: string;
  hint: string;
}) {
  const t = useTranslations("map");
  const gps = useGpsFix();
  const [tab, setTab] = useState<"gps" | "map" | "address">("gps");
  const [point, setPoint] = useState<PickedPoint | null>(initial);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  });

  // A fresh start each time the window opens.
  const [openedFor, setOpenedFor] = useState(false);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) {
      setPoint(initial);
      setResults(null);
      setSearchError(null);
      setQ("");
      setTab("gps");
    }
  }

  // Keep the marker on the chosen point; it can be dragged to adjust.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!point) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      markerRef.current = new maplibregl.Marker({ color: MAP_COLORS.accent, draggable: true }).setLngLat([point.lng, point.lat]).addTo(map);
      markerRef.current.on("dragend", () => {
        const ll = markerRef.current!.getLngLat();
        setPoint({ lat: round6(ll.lat), lng: round6(ll.lng), accuracy: null, source: "map" });
      });
    } else {
      markerRef.current.setLngLat([point.lng, point.lat]);
    }
    map.flyTo({ center: [point.lng, point.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
  }, [point]);

  const onReady = (map: MapLibreMap) => {
    mapRef.current = map;
    if (initial) map.jumpTo({ center: [initial.lng, initial.lat], zoom: 16 });
    else if (focus) map.jumpTo({ center: [focus.lng, focus.lat], zoom: focus.zoom });
    map.on("click", (e) => {
      if (tabRef.current !== "map") return;
      setPoint({ lat: round6(e.lngLat.lat), lng: round6(e.lngLat.lng), accuracy: null, source: "map" });
    });
    // The marker effect ran before the map existed; draw the point now.
    if (initial) setPoint({ ...initial });
    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current = null;
    };
  };

  const captureGps = async () => {
    const fix = await gps.capture();
    if (fix) setPoint({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, source: "gps" });
  };

  const search = async () => {
    if (q.trim().length < 3) return;
    setSearching(true);
    setSearchError(null);
    const res = await fetch(`/api/v1/geo/search?q=${encodeURIComponent(q.trim())}`).catch(() => null);
    const body = res ? ((await res.json().catch(() => null)) as { data?: Place[] } | null) : null;
    setSearching(false);
    if (!res?.ok || !body?.data) return void setSearchError(t("point.searchFailed"));
    setResults(body.data);
  };

  const outside = point ? !inTanzania(point.lat, point.lng) : false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{hint}</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="gps">
              <LocateFixed aria-hidden />
              {t("point.gps")}
            </TabsTrigger>
            <TabsTrigger value="map">
              <MapPin aria-hidden />
              {t("point.map")}
            </TabsTrigger>
            <TabsTrigger value="address">
              <Search aria-hidden />
              {t("point.address")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="gps" className="space-y-2 pt-2">
            <Button type="button" onClick={() => void captureGps()} disabled={gps.fixing}>
              {gps.fixing ? <Spinner /> : <LocateFixed aria-hidden />}
              {gps.fixing ? t("gps.reading") : t("point.useGps")}
            </Button>
            {gps.error ? (
              <Alert variant="destructive">
                <AlertDescription>{t(`gps.errors.${gps.error}`)}</AlertDescription>
              </Alert>
            ) : null}
          </TabsContent>
          <TabsContent value="map" className="pt-2">
            <p className="text-sm text-muted-foreground">{t("point.mapHint")}</p>
          </TabsContent>
          <TabsContent value="address" className="space-y-2 pt-2">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void search();
              }}
            >
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("point.searchPlaceholder")} aria-label={t("point.searchPlaceholder")} />
              <Button type="submit" variant="outline" disabled={searching || q.trim().length < 3}>
                {searching ? <Spinner /> : <Search aria-hidden />}
                {t("point.search")}
              </Button>
            </form>
            {searchError ? <p className="text-sm text-danger">{searchError}</p> : null}
            {results ? (
              results.length ? (
                <ul className="max-h-36 space-y-1 overflow-y-auto">
                  {results.map((r) => (
                    <li key={`${r.lat},${r.lng}`}>
                      <button
                        type="button"
                        className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                        onClick={() => setPoint({ lat: round6(r.lat), lng: round6(r.lng), accuracy: null, source: "address" })}
                      >
                        {r.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("point.noResults")}</p>
              )
            ) : null}
          </TabsContent>
        </Tabs>
        <div className="h-[min(50vh,22rem)] overflow-hidden rounded-lg border">
          <BaseMap onReady={onReady} ariaLabel={t("point.mapLabel")} className="h-full w-full" />
        </div>
        <div className="min-h-10 text-sm">
          {point ? (
            <div className="space-y-0.5">
              <p className="tabular-nums">{t("point.chosen", { lat: point.lat.toFixed(6), lng: point.lng.toFixed(6) })}</p>
              {point.source === "gps" && point.accuracy !== null ? (
                <p className={point.accuracy > GPS_GOOD_ACCURACY_M ? "text-warning" : "text-muted-foreground"}>
                  {point.accuracy > GPS_GOOD_ACCURACY_M ? t("gps.weak", { m: point.accuracy }) : t("gps.accuracy", { m: point.accuracy })}
                </p>
              ) : (
                <p className="text-muted-foreground">{t(point.source === "address" ? "point.fromAddress" : "gps.byHand")}</p>
              )}
              {outside ? <p className="text-danger">{t("point.outside")}</p> : null}
            </div>
          ) : (
            <p className="text-muted-foreground">{t("point.none")}</p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("point.cancel")}
          </Button>
          <Button
            type="button"
            disabled={!point || outside}
            onClick={() => {
              if (!point) return;
              onPick(point);
              onOpenChange(false);
            }}
          >
            {t("point.use")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
