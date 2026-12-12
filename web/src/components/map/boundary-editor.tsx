"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { Crosshair, Footprints, LocateFixed, MapPin, Pause, PenLine, Play, Radio, Square, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { centroid, circleRing, distanceM, fromPolygon, polygonAreaHa, round6, toPolygon } from "@/lib/geo";
import type { GeoJsonPolygon } from "@/lib/types";
import { BaseMap, MAP_COLORS } from "./base-map";
import { useBoundaryWalk, WALK_MAX_ACCURACY_M } from "./use-boundary-walk";

type Mode = "boundary" | "point" | "walk";

export type BoundaryValue = { boundary: GeoJsonPolygon | null; lat: number | null; lng: number | null };

const EMPTY_FC = { type: "FeatureCollection" as const, features: [] };
/** Above this many points (a walked boundary), corners are small dots that cannot be dragged. */
const MAX_DRAGGABLE = 30;

/**
 * Draw a farm boundary by clicking its corners (drag a corner to move it),
 * or by walking around it with a phone, and place the GPS point. Area is
 * shown as you draw.
 */
export function BoundaryEditor({
  value,
  onChange,
  focus,
  farmerId,
}: {
  value: BoundaryValue;
  onChange: (next: BoundaryValue) => void;
  /** Where to centre the map when there is no boundary or point yet. */
  focus?: [number, number] | null;
  /** Farmer of the farm, shown to the office when a walk is shared live. */
  farmerId?: string | null;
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

  const append = useCallback(
    (p: [number, number], minSpacing?: number) => {
      const pts = pointsRef.current;
      const last = pts[pts.length - 1];
      if (minSpacing && last && distanceM(last, p) < minSpacing) return;
      const next = [...pts, p];
      pointsRef.current = next;
      commit(next);
    },
    [commit],
  );
  const walk = useBoundaryWalk({ points, append, farmerId });
  const [follow, setFollow] = useState(true);
  const [coarse] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);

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
    const many = pts.length > MAX_DRAGGABLE;
    (map.getSource("draw-verts") as GeoJSONSource | undefined)?.setData(
      many
        ? { type: "FeatureCollection", features: pts.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } })) }
        : EMPTY_FC,
    );
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = (many ? [] : pts).map((p, i) => {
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

  // Where the officer is, the GPS accuracy ring, and the dashed line back to the start.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pos = walk.position;
    const here: [number, number] | null = pos && walk.state !== "idle" ? [pos.lng, pos.lat] : null;
    (map.getSource("walk-pos") as GeoJSONSource | undefined)?.setData(
      here ? { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: here } } : EMPTY_FC,
    );
    (map.getSource("walk-acc") as GeoJSONSource | undefined)?.setData(
      here && pos?.accuracy
        ? { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circleRing(here, pos.accuracy)] } }
        : EMPTY_FC,
    );
    const first = points[0];
    const last = points[points.length - 1];
    const from = here ?? last;
    (map.getSource("walk-close") as GeoJSONSource | undefined)?.setData(
      walk.state !== "idle" && first && from && points.length >= 2
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: here && last ? [last, here, first] : [from, first] } }
        : EMPTY_FC,
    );
    if (here && follow && walk.state === "walking") {
      // Far out (the whole country), jump; close in, glide along with the officer.
      if (map.getZoom() < 15) map.jumpTo({ center: here, zoom: 17 });
      else map.easeTo({ center: here, duration: 500 });
    }
  }, [walk.position, walk.state, points, follow]);
  useEffect(() => drawPoint(), [value.lat, value.lng, drawPoint]);

  const onReady = (map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource("draw-poly", { type: "geojson", data: EMPTY_FC });
    map.addSource("draw-line", { type: "geojson", data: EMPTY_FC });
    map.addLayer({ id: "draw-fill", type: "fill", source: "draw-poly", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.15 } });
    map.addLayer({ id: "draw-line", type: "line", source: "draw-line", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
    map.addLayer({ id: "draw-outline", type: "line", source: "draw-poly", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
    map.addSource("draw-verts", { type: "geojson", data: EMPTY_FC });
    map.addLayer({
      id: "draw-verts",
      type: "circle",
      source: "draw-verts",
      paint: { "circle-color": MAP_COLORS.accent, "circle-radius": 2.5, "circle-stroke-width": 1, "circle-stroke-color": MAP_COLORS.white },
    });
    map.addSource("walk-acc", { type: "geojson", data: EMPTY_FC });
    map.addSource("walk-close", { type: "geojson", data: EMPTY_FC });
    map.addSource("walk-pos", { type: "geojson", data: EMPTY_FC });
    map.addLayer({ id: "walk-acc", type: "fill", source: "walk-acc", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.1 } });
    map.addLayer({
      id: "walk-close",
      type: "line",
      source: "walk-close",
      paint: { "line-color": MAP_COLORS.accent, "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0.7 },
    });
    map.addLayer({
      id: "walk-pos",
      type: "circle",
      source: "walk-pos",
      paint: { "circle-color": MAP_COLORS.primary, "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": MAP_COLORS.white },
    });
    // Moving the map by hand stops it following the officer.
    map.on("dragstart", () => setFollow(false));
    map.getCanvas().style.cursor = "crosshair";

    map.on("click", (e) => {
      const p: [number, number] = [round6(e.lngLat.lng), round6(e.lngLat.lat)];
      if (modeRef.current === "walk") return;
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
  const pos = walk.position;
  const weak = pos?.accuracy != null && pos.accuracy > WALK_MAX_ACCURACY_M;
  const toStart = pos && points.length >= 3 && walk.state !== "idle" ? Math.round(distanceM([pos.lng, pos.lat], points[0])) : null;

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
        <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={(v) => v && setMode(v as Mode)} disabled={walk.state !== "idle"}>
          <ToggleGroupItem value="boundary" aria-label={t("drawBoundary")}>
            <PenLine aria-hidden />
            {t("drawBoundary")}
          </ToggleGroupItem>
          <ToggleGroupItem value="point" aria-label={t("placePoint")}>
            <MapPin aria-hidden />
            {t("placePoint")}
          </ToggleGroupItem>
          <ToggleGroupItem value="walk" aria-label={t("walk.mode")}>
            <Footprints aria-hidden />
            {t("walk.mode")}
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
      {mode === "walk" ? (
        <div className="space-y-2 rounded-lg border p-3">
          {!coarse ? (
            <Alert>
              <TriangleAlert aria-hidden />
              <AlertDescription>{t("walk.desktop")}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {walk.state === "walking" ? (
              <Button type="button" variant="secondary" size="sm" onClick={walk.pause}>
                <Pause aria-hidden />
                {t("walk.pause")}
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={() => void walk.start()}>
                <Play aria-hidden />
                {walk.state === "paused" || points.length ? t("walk.continue") : t("walk.start")}
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={walk.addCorner}>
              <MapPin aria-hidden />
              {t("walk.addCorner")}
            </Button>
            {walk.state !== "idle" ? (
              <Button type="button" variant="outline" size="sm" onClick={walk.finish}>
                <Square aria-hidden />
                {t("walk.finish")}
              </Button>
            ) : null}
            {walk.state === "walking" && !follow ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setFollow(true)}>
                <LocateFixed aria-hidden />
                {t("walk.follow")}
              </Button>
            ) : null}
            {walk.state !== "idle" ? (
              <Badge variant={walk.state === "walking" ? "default" : "secondary"}>{t(walk.state === "walking" ? "walk.walking" : "walk.paused")}</Badge>
            ) : null}
            {walk.shared ? (
              <Badge variant="outline">
                <Radio aria-hidden />
                {t("walk.shared")}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-live="polite">
            {walk.state === "walking" && !pos ? <span>{t("walk.waiting")}</span> : null}
            {pos?.accuracy != null && walk.state !== "idle" ? (
              <span className={weak ? "font-medium text-warning" : undefined}>
                {weak ? t("walk.weak", { m: pos.accuracy }) : t("walk.accuracy", { m: pos.accuracy })}
              </span>
            ) : null}
            {toStart !== null ? <span>{t("walk.toStart", { m: toStart })}</span> : null}
            {walk.state === "walking" && walk.keepAwake === false ? <span>{t("walk.keepOpen")}</span> : null}
          </div>
          {walk.error ? <p className="text-xs text-destructive">{t(`walk.errors.${walk.error}`)}</p> : null}
        </div>
      ) : null}
      <div className="h-80">
        <BaseMap onReady={onReady} ariaLabel={t("editorLabel")} />
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {mode === "boundary" ? t("boundaryHint") : mode === "walk" ? t("walk.hint") : t("pointHint")}{" "}
        {points.length >= 3 ? t("area", { ha: format.number(area, { maximumFractionDigits: 2 }) }) : t("points", { n: points.length })}
      </p>
    </div>
  );
}
