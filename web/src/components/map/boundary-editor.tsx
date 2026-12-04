"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { Crosshair, MapPin, PenLine, Trash2, Undo2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { centroid, fromPolygon, polygonAreaHa, round6, toPolygon } from "@/lib/geo";
import type { GeoJsonPolygon } from "@/lib/types";
import { BaseMap, MAP_COLORS } from "./base-map";

type Mode = "boundary" | "point";

export type BoundaryValue = { boundary: GeoJsonPolygon | null; lat: number | null; lng: number | null };

const EMPTY_FC = { type: "FeatureCollection" as const, features: [] };

/**
 * Draw a farm boundary by clicking its corners (drag a corner to move it),
 * and place the GPS point. Area is shown as you draw.
 */
export function BoundaryEditor({
  value,
  onChange,
  focus,
}: {
  value: BoundaryValue;
  onChange: (next: BoundaryValue) => void;
  /** Where to centre the map when there is no boundary or point yet. */
  focus?: [number, number] | null;
}) {
  const t = useTranslations("map");
  const format = useFormatter();
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const pointMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mode, setMode] = useState<Mode>("boundary");
  const [points, setPoints] = useState<[number, number][]>(() => fromPolygon(value.boundary));
  const modeRef = useRef(mode);
  const valueRef = useRef(value);
  const pointsRef = useRef(points);
  // Event handlers read the latest props and state through these refs.
  useEffect(() => {
    modeRef.current = mode;
    valueRef.current = value;
    pointsRef.current = points;
  });

  const commit = useCallback(
    (next: [number, number][]) => {
      setPoints(next);
      onChange({ ...valueRef.current, boundary: toPolygon(next) });
    },
    [onChange],
  );

  // Redraw polygon layers and vertex markers.
  const redraw = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts = pointsRef.current;
    const poly = toPolygon(pts);
    (map.getSource("draw-poly") as GeoJSONSource | undefined)?.setData(
      poly ? { type: "Feature", properties: {}, geometry: poly } : EMPTY_FC,
    );
    (map.getSource("draw-line") as GeoJSONSource | undefined)?.setData(
      pts.length >= 2 ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } } : EMPTY_FC,
    );
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = pts.map((p, i) => {
      const el = document.createElement("div");
      el.className = "size-3.5 rounded-full border-2 border-white bg-[#1D4ED8] shadow-sm cursor-move";
      el.setAttribute("aria-label", t("vertex", { n: i + 1 }));
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map);
      marker.on("dragend", () => {
        const ll = marker.getLngLat();
        const next = [...pointsRef.current];
        next[i] = [round6(ll.lng), round6(ll.lat)];
        commit(next);
      });
      return marker;
    });
  }, [commit, t]);

  const drawPoint = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const { lat, lng } = valueRef.current;
    if (lat === null || lng === null) {
      pointMarkerRef.current?.remove();
      pointMarkerRef.current = null;
      return;
    }
    if (!pointMarkerRef.current) {
      pointMarkerRef.current = new maplibregl.Marker({ color: MAP_COLORS.primary, draggable: true }).setLngLat([lng, lat]).addTo(map);
      pointMarkerRef.current.on("dragend", () => {
        const ll = pointMarkerRef.current!.getLngLat();
        onChange({ ...valueRef.current, lat: round6(ll.lat), lng: round6(ll.lng) });
      });
    } else {
      pointMarkerRef.current.setLngLat([lng, lat]);
    }
  }, [onChange]);

  useEffect(() => redraw(), [points, redraw]);
  useEffect(() => drawPoint(), [value.lat, value.lng, drawPoint]);

  const onReady = (map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource("draw-poly", { type: "geojson", data: EMPTY_FC });
    map.addSource("draw-line", { type: "geojson", data: EMPTY_FC });
    map.addLayer({ id: "draw-fill", type: "fill", source: "draw-poly", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.15 } });
    map.addLayer({ id: "draw-line", type: "line", source: "draw-line", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
    map.addLayer({ id: "draw-outline", type: "line", source: "draw-poly", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
    map.getCanvas().style.cursor = "crosshair";

    map.on("click", (e) => {
      const p: [number, number] = [round6(e.lngLat.lng), round6(e.lngLat.lat)];
      if (modeRef.current === "boundary") commit([...pointsRef.current, p]);
      else onChange({ ...valueRef.current, lat: p[1], lng: p[0] });
    });

    // Frame existing data, else the focus point.
    const pts = pointsRef.current;
    const { lat, lng } = valueRef.current;
    if (pts.length) {
      const b = new maplibregl.LngLatBounds();
      pts.forEach((p) => b.extend(p));
      map.fitBounds(b, { padding: 60, maxZoom: 18, duration: 0 });
    } else if (lat !== null && lng !== null) {
      map.jumpTo({ center: [lng, lat], zoom: 16 });
    } else if (focus) {
      map.jumpTo({ center: focus, zoom: 12 });
    }
    redraw();
    drawPoint();
  };

  const area = polygonAreaHa(toPolygon(points));

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = round6(pos.coords.latitude);
        const lng = round6(pos.coords.longitude);
        onChange({ ...valueRef.current, lat, lng });
        mapRef.current?.flyTo({ center: [lng, lat], zoom: 16 });
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={(v) => v && setMode(v as Mode)}>
          <ToggleGroupItem value="boundary" aria-label={t("drawBoundary")}>
            <PenLine aria-hidden />
            {t("drawBoundary")}
          </ToggleGroupItem>
          <ToggleGroupItem value="point" aria-label={t("placePoint")}>
            <MapPin aria-hidden />
            {t("placePoint")}
          </ToggleGroupItem>
        </ToggleGroup>
        <Button type="button" variant="outline" size="sm" disabled={!points.length} onClick={() => commit(points.slice(0, -1))}>
          <Undo2 aria-hidden />
          {t("undo")}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={!points.length} onClick={() => commit([])}>
          <Trash2 aria-hidden />
          {t("clear")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={points.length < 3}
          onClick={() => {
            const c = centroid(points);
            if (c) onChange({ ...valueRef.current, boundary: toPolygon(points), lng: c[0], lat: c[1] });
          }}
        >
          <Crosshair aria-hidden />
          {t("pointFromBoundary")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={useMyLocation}>
          <MapPin aria-hidden />
          {t("myLocation")}
        </Button>
      </div>
      <div className="h-80">
        <BaseMap onReady={onReady} ariaLabel={t("editorLabel")} />
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {mode === "boundary" ? t("boundaryHint") : t("pointHint")}{" "}
        {points.length >= 3 ? t("area", { ha: format.number(area, { maximumFractionDigits: 2 }) }) : t("points", { n: points.length })}
      </p>
    </div>
  );
}
