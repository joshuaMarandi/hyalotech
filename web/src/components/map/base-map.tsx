"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import { type Map as MapLibreMap, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { TZ_BOUNDS } from "@/lib/geo";
import { cn } from "@/lib/utils";

// MapLibre's worker draws every shape (GeoJSON) on the map. The bundler
// does not ship it, so it is copied to public/vendor before dev and build
// (scripts/copy-map-worker.mjs).
maplibregl.setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);

/** Free OpenStreetMap raster tiles. Attribution is required by the tile policy. */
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
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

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
  const container = useRef<HTMLDivElement>(null);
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
      cleanup = readyRef.current(map);
    });
    return () => {
      if (typeof cleanup === "function") cleanup();
      map.remove();
    };
    // The map is created once; bounds changes are handled by callers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={container} role="region" aria-label={ariaLabel} className={cn("h-full w-full overflow-hidden rounded-lg border", className)} />;
}
