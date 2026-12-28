"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Map as MapIcon, Satellite } from "lucide-react";
import * as maplibregl from "maplibre-gl";
import { type Map as MapLibreMap, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { TZ_BOUNDS } from "@/lib/geo";
import { cn } from "@/lib/utils";

// MapLibre's worker draws every shape (GeoJSON) on the map. The bundler
// does not ship it, so it is copied to public/vendor before dev and build
// (scripts/copy-map-worker.mjs).
maplibregl.setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);

/**
 * Base layers: the OpenStreetMap street map and Esri World Imagery (satellite
 * photos) with place names on top. Both are in one style and only one is
 * visible, so switching never removes the farm shapes drawn above them.
 * Attribution is required by both tile policies.
 */
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const STREET_LAYERS = ["osm"];
const SATELLITE_LAYERS = ["satellite", "satellite-labels"];
export const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    },
    satellite: {
      type: "raster",
      tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
    },
    "satellite-labels": {
      type: "raster",
      tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: "osm", type: "raster", source: "osm" },
    { id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" } },
    { id: "satellite-labels", type: "raster", source: "satellite-labels", layout: { visibility: "none" } },
  ],
};

type BaseLayer = "street" | "satellite";
const BASE_LAYER_KEY = "hyalo.map.base";

function readBaseLayer(): BaseLayer {
  try {
    return localStorage.getItem(BASE_LAYER_KEY) === "satellite" ? "satellite" : "street";
  } catch {
    return "street";
  }
}

function applyBaseLayer(map: MapLibreMap, layer: BaseLayer) {
  for (const id of STREET_LAYERS) map.setLayoutProperty(id, "visibility", layer === "street" ? "visible" : "none");
  for (const id of SATELLITE_LAYERS) map.setLayoutProperty(id, "visibility", layer === "satellite" ? "visible" : "none");
}

export const MAP_COLORS = {
  accent: "#1D4ED8",
  primary: "#0C1D4E",
  success: "#16A34A",
  warning: "#D97706",
  white: "#FFFFFF",
};

/** MapLibre map that calls onReady once the style has loaded. */
export function BaseMap({
  onReady,
  className,
  initialBounds = TZ_BOUNDS,
  ariaLabel,
}: {
  onReady: (map: MapLibreMap) => void | (() => void);
  className?: string;
  initialBounds?: [[number, number], [number, number]];
  ariaLabel: string;
}) {
  const t = useTranslations("map");
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [base, setBase] = useState<BaseLayer>("street");
  const readyRef = useRef(onReady);
  useEffect(() => {
    readyRef.current = onReady;
  });

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: OSM_STYLE,
      bounds: initialBounds,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    let cleanup: void | (() => void);
    map.on("load", () => {
      const saved = readBaseLayer();
      applyBaseLayer(map, saved);
      setBase(saved);
      mapRef.current = map;
      cleanup = readyRef.current(map);
    });
    return () => {
      if (typeof cleanup === "function") cleanup();
      mapRef.current = null;
      map.remove();
    };
    // The map is created once; bounds changes are handled by callers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchTo = (next: BaseLayer) => {
    setBase(next);
    if (mapRef.current) applyBaseLayer(mapRef.current, next);
    try {
      localStorage.setItem(BASE_LAYER_KEY, next);
    } catch {
      // Private browsing: the choice lasts for this page only.
    }
  };
  const next: BaseLayer = base === "street" ? "satellite" : "street";
  const label = next === "satellite" ? t("showSatellite") : t("showStreet");

  return (
    <div className={cn("relative h-full w-full overflow-hidden rounded-lg border", className)}>
      <div ref={container} role="region" aria-label={ariaLabel} className="h-full w-full" />
      <button
        type="button"
        onClick={() => switchTo(next)}
        aria-pressed={base === "satellite"}
        title={label}
        className="absolute top-2.5 left-2.5 z-10 inline-flex h-8 items-center gap-1.5 rounded-md border bg-card/95 px-2.5 text-xs font-medium text-foreground shadow-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {next === "satellite" ? <Satellite className="size-4" aria-hidden /> : <MapIcon className="size-4" aria-hidden />}
        {next === "satellite" ? t("satellite") : t("street")}
      </button>
    </div>
  );
}
