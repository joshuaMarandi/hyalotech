"use client";

import { useCallback, useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { FeatureCollection, LineString, Point, Polygon } from "geojson";
import type { LiveWalk } from "./use-live-walks";
import { BaseMap, MAP_COLORS } from "./base-map";

export type FarmMapPoint = {
  id: string;
  farm_code: string;
  farmer_name: string;
  crop_label: string;
  size_label: string;
  lat: number;
  lng: number;
  boundary: Polygon | null;
};


function walkLines(walks: LiveWalk[]): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: walks
      .map((w) => {
        const here: [number, number] | null = w.lat !== null && w.lng !== null ? [w.lng, w.lat] : null;
        const coords = here ? [...w.points, here] : w.points;
        return { type: "Feature" as const, properties: { id: w.id }, geometry: { type: "LineString" as const, coordinates: coords } };
      })
      .filter((f) => f.geometry.coordinates.length >= 2),
  };
}

function walkPositions(walks: LiveWalk[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: walks
      .filter((w) => w.lat !== null && w.lng !== null)
      .map((w) => ({ type: "Feature", properties: { id: w.id, paused: w.status === "paused" }, geometry: { type: "Point", coordinates: [w.lng as number, w.lat as number] } })),
  };
}

function toPoints(farms: FarmMapPoint[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: farms.map((f) => ({ type: "Feature", properties: { id: f.id }, geometry: { type: "Point", coordinates: [f.lng, f.lat] } })),
  };
}

function toBoundaries(farms: FarmMapPoint[]): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: farms.filter((f) => f.boundary).map((f) => ({ type: "Feature", properties: { id: f.id }, geometry: f.boundary as Polygon })),
  };
}

/** Builds popup content with DOM APIs so farm data is never parsed as HTML. */
function popupContent(farm: FarmMapPoint, openLabel: string, onOpen: (id: string) => void) {
  const root = document.createElement("div");
  root.className = "space-y-1 text-sm";
  const code = document.createElement("div");
  code.className = "font-mono text-xs text-muted-foreground";
  code.textContent = farm.farm_code;
  const name = document.createElement("div");
  name.className = "font-medium text-foreground";
  name.textContent = farm.farmer_name;
  const meta = document.createElement("div");
  meta.className = "text-muted-foreground";
  meta.textContent = `${farm.crop_label} - ${farm.size_label}`;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mt-1 text-sm font-medium text-brand-accent hover:underline";
  button.textContent = openLabel;
  button.addEventListener("click", () => onOpen(farm.id));
  root.append(code, name, meta, button);
  return root;
}

/** Farm map: every farm as a dot at every zoom, boundaries when big enough, and walks in progress. */
export function FarmMapView({
  farms,
  ariaLabel,
  openLabel,
  onOpenFarm,
  walks = [],
  focusWalk,
}: {
  farms: FarmMapPoint[];
  ariaLabel: string;
  openLabel: string;
  onOpenFarm: (id: string) => void;
  /** Boundary walks in progress, drawn over the farms. */
  walks?: LiveWalk[];
  /** A walk to zoom to; the object changes each time the user asks. */
  focusWalk?: { id: string } | null;
}) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const farmsRef = useRef(farms);
  const openRef = useRef({ openLabel, onOpenFarm });
  useEffect(() => {
    openRef.current = { openLabel, onOpenFarm };
  }, [openLabel, onOpenFarm]);

  const fit = useCallback((map: MapLibreMap, list: FarmMapPoint[]) => {
    if (!list.length) return;
    const bounds = new maplibregl.LngLatBounds();
    list.forEach((f) => bounds.extend([f.lng, f.lat]));
    map.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 0 });
  }, []);

  useEffect(() => {
    farmsRef.current = farms;
    const map = mapRef.current;
    if (!map) return;
    (map.getSource("farms") as GeoJSONSource | undefined)?.setData(toPoints(farms));
    (map.getSource("boundaries") as GeoJSONSource | undefined)?.setData(toBoundaries(farms));
    fit(map, farms);
  }, [farms, fit]);

  const walksRef = useRef(walks);
  useEffect(() => {
    walksRef.current = walks;
    const map = mapRef.current;
    if (!map) return;
    (map.getSource("walk-lines") as GeoJSONSource | undefined)?.setData(walkLines(walks));
    (map.getSource("walk-points") as GeoJSONSource | undefined)?.setData(walkPositions(walks));
  }, [walks]);

  // A click before the map has loaded is applied once it has (see onReady).
  const pendingFocus = useRef<{ id: string } | null>(null);
  const showWalk = useCallback((map: MapLibreMap, id: string) => {
    const walk = walksRef.current.find((w) => w.id === id);
    if (!walk) return;
    const bounds = new maplibregl.LngLatBounds();
    walk.points.forEach((p) => bounds.extend(p));
    if (walk.lat !== null && walk.lng !== null) bounds.extend([walk.lng, walk.lat]);
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 60, maxZoom: 18 });
  }, []);
  useEffect(() => {
    if (!focusWalk) return;
    if (mapRef.current) showWalk(mapRef.current, focusWalk.id);
    else pendingFocus.current = focusWalk;
  }, [focusWalk, showWalk]);

  const onReady = useCallback(
    (map: MapLibreMap) => {
      mapRef.current = map;
      map.addSource("farms", { type: "geojson", data: toPoints(farmsRef.current) });
      map.addSource("boundaries", { type: "geojson", data: toBoundaries(farmsRef.current) });
      // Boundaries at every zoom: too small to see from far away, but drawn as soon as they are big enough.
      map.addLayer({ id: "boundary-fill", type: "fill", source: "boundaries", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.15 } });
      map.addLayer({
        id: "boundary-line",
        type: "line",
        source: "boundaries",
        paint: { "line-color": MAP_COLORS.accent, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 14, 2] },
      });
      // Every farm is a dot at every zoom. Zoomed out, the dots are small and
      // see-through, so places with many farms build up darker than places
      // with few, and empty places stay empty.
      map.addLayer({
        id: "farm-points",
        type: "circle",
        source: "farms",
        paint: {
          "circle-color": MAP_COLORS.accent,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 3.5, 9, 4, 13, 6, 16, 7],
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 11, 0.8, 13, 1],
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 0, 13, 2],
          "circle-stroke-color": MAP_COLORS.white,
        },
      });

      map.addSource("walk-lines", { type: "geojson", data: walkLines(walksRef.current) });
      map.addSource("walk-points", { type: "geojson", data: walkPositions(walksRef.current) });
      map.addLayer({ id: "walk-lines", type: "line", source: "walk-lines", paint: { "line-color": MAP_COLORS.warning, "line-width": 3 } });
      map.addLayer({
        id: "walk-points",
        type: "circle",
        source: "walk-points",
        paint: {
          "circle-color": ["case", ["get", "paused"], MAP_COLORS.white, MAP_COLORS.warning],
          "circle-radius": 8,
          "circle-stroke-width": 3,
          "circle-stroke-color": ["case", ["get", "paused"], MAP_COLORS.warning, MAP_COLORS.white],
        },
      });

      const openPopup = (id: string, lngLat: maplibregl.LngLatLike) => {
        const farm = farmsRef.current.find((f) => f.id === id);
        if (!farm) return;
        new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
          .setLngLat(lngLat)
          .setDOMContent(popupContent(farm, openRef.current.openLabel, (fid) => openRef.current.onOpenFarm(fid)))
          .addTo(map);
      };
      map.on("click", "farm-points", (e) => {
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (id) openPopup(id, e.lngLat);
      });
      map.on("click", "boundary-fill", (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["farm-points"] }).length) return;
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (id) openPopup(id, e.lngLat);
      });
      for (const layer of ["farm-points", "boundary-fill"]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }

      fit(map, farmsRef.current);
      if (pendingFocus.current) showWalk(map, pendingFocus.current.id);
      pendingFocus.current = null;
      return () => {
        mapRef.current = null;
      };
    },
    [fit, showWalk],
  );

  return <BaseMap onReady={onReady} ariaLabel={ariaLabel} className="h-full" />;
}
