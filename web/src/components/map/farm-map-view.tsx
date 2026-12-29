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

export type SamplePoint = { lat: number; lng: number; title: string };

function toSamplePoints(points: SamplePoint[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: points.map((p) => ({ type: "Feature", properties: { title: p.title }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })),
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

/** Blue location pin, drawn at twice the size for sharp screens. */
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="72" viewBox="0 0 28 36"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 35 14 35s12.5-12.5 12.5-21.7C26.5 6.4 21 1 14 1z" fill="${MAP_COLORS.accent}" stroke="#FFFFFF" stroke-width="2"/><circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/></svg>`;

async function loadPin(): Promise<HTMLImageElement> {
  const img = new Image(56, 72);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PIN_SVG)}`;
  await img.decode();
  return img;
}

/** Builds popup content with DOM APIs so farm data is never parsed as HTML. */
function popupContent(farm: FarmMapPoint, openLabel: string, noBoundaryLabel: string, onOpen: (id: string) => void) {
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
  root.append(code, name, meta);
  if (!farm.boundary) {
    const note = document.createElement("div");
    note.className = "text-xs font-medium text-warning";
    note.textContent = noBoundaryLabel;
    root.append(note);
  }
  root.append(button);
  return root;
}

/** Farm map: every farm as a blue pin at every zoom, its boundary when it has one, and walks in progress. */
export function FarmMapView({
  farms,
  ariaLabel,
  openLabel,
  noBoundaryLabel,
  onOpenFarm,
  walks = [],
  focusWalk,
  samplePoints = [],
}: {
  farms: FarmMapPoint[];
  ariaLabel: string;
  openLabel: string;
  /** Shown in a farm's popup when it has no boundary yet. */
  noBoundaryLabel: string;
  onOpenFarm: (id: string) => void;
  /** Boundary walks in progress, drawn over the farms. */
  walks?: LiveWalk[];
  /** A walk to zoom to; the object changes each time the user asks. */
  focusWalk?: { id: string } | null;
  /** Soil sample GPS points, drawn as small dots. */
  samplePoints?: SamplePoint[];
}) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const farmsRef = useRef(farms);
  const openRef = useRef({ openLabel, noBoundaryLabel, onOpenFarm });
  useEffect(() => {
    openRef.current = { openLabel, noBoundaryLabel, onOpenFarm };
  }, [openLabel, noBoundaryLabel, onOpenFarm]);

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

  const samplesRef = useRef(samplePoints);
  useEffect(() => {
    samplesRef.current = samplePoints;
    (mapRef.current?.getSource("sample-points") as GeoJSONSource | undefined)?.setData(toSamplePoints(samplePoints));
  }, [samplePoints]);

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
      map.addLayer({
        id: "boundary-fill",
        type: "fill",
        source: "boundaries",
        paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.2 },
      });
      map.addLayer({
        id: "boundary-line",
        type: "line",
        source: "boundaries",
        paint: { "line-color": MAP_COLORS.accent, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 14, 3] },
      });

      map.addSource("sample-points", { type: "geojson", data: toSamplePoints(samplesRef.current) });
      map.addLayer({
        id: "sample-points",
        type: "circle",
        source: "sample-points",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2, 13, 4, 17, 6],
          "circle-color": MAP_COLORS.warning,
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 1,
        },
      });
      map.on("click", "sample-points", (e) => {
        const title = e.features?.[0]?.properties.title as string | undefined;
        if (!title) return;
        const el = document.createElement("div");
        el.className = "font-mono text-xs";
        el.textContent = title;
        new maplibregl.Popup({ closeButton: true, maxWidth: "220px" }).setLngLat(e.lngLat).setDOMContent(el).addTo(map);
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
          .setDOMContent(popupContent(farm, openRef.current.openLabel, openRef.current.noBoundaryLabel, (fid) => openRef.current.onOpenFarm(fid)))
          .addTo(map);
      };
      const hover = (layer: string) => {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      };
      map.on("click", "boundary-fill", (e) => {
        if (map.getLayer("farm-points") && map.queryRenderedFeatures(e.point, { layers: ["farm-points"] }).length) return;
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (id) openPopup(id, e.lngLat);
      });
      hover("boundary-fill");

      // Every farm is a blue location pin at every zoom. Zoomed out, the pins
      // are small and see-through, so busy places look darker than empty ones.
      // The pin is an image, loaded before its layer is added.
      void loadPin().then((img) => {
        if (mapRef.current !== map) return;
        if (!map.hasImage("farm-pin")) map.addImage("farm-pin", img, { pixelRatio: 2 });
        map.addLayer(
          {
            id: "farm-points",
            type: "symbol",
            source: "farms",
            layout: {
              "icon-image": "farm-pin",
              "icon-anchor": "bottom",
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
              "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.45, 9, 0.6, 13, 0.9, 17, 0.7],
            },
            paint: { "icon-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 11, 0.85, 13, 1] },
          },
          "walk-lines",
        );
        map.on("click", "farm-points", (e) => {
          const id = e.features?.[0]?.properties.id as string | undefined;
          if (id) openPopup(id, e.lngLat);
        });
        hover("farm-points");
      });

      fit(map, farmsRef.current);
      if (pendingFocus.current) showWalk(map, pendingFocus.current.id);
      pendingFocus.current = null;
      return () => {
        mapRef.current = null;
      };
    },
    [fit, showWalk],
  );

  return <BaseMap onReady={onReady} ariaLabel={ariaLabel} className="h-full" imagery />;
}
