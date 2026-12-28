"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import type { GeoJsonPolygon } from "@/lib/types";
import { BaseMap, MAP_COLORS } from "./base-map";

const EMPTY = { type: "FeatureCollection" as const, features: [] };

/**
 * Read-only map in a form. It moves to the region, district or ward as they
 * are picked, and shows the farm once it is mapped.
 */
export function LocatorMap({
  boundary,
  lat,
  lng,
  focus,
  className,
}: {
  boundary: GeoJsonPolygon | null;
  lat: number | null;
  lng: number | null;
  focus: { lat: number; lng: number; zoom: number } | null;
  className?: string;
}) {
  const t = useTranslations("map");
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const show = (map: MapLibreMap) => {
    (map.getSource("farm") as GeoJSONSource | undefined)?.setData(boundary ? { type: "Feature", properties: {}, geometry: boundary } : EMPTY);
    markerRef.current?.remove();
    markerRef.current = lat !== null && lng !== null ? new maplibregl.Marker({ color: MAP_COLORS.primary }).setLngLat([lng, lat]).addTo(map) : null;
    const b = new maplibregl.LngLatBounds();
    boundary?.coordinates[0].forEach(([x, y]) => b.extend([x, y]));
    if (lat !== null && lng !== null) b.extend([lng, lat]);
    if (!b.isEmpty()) map.fitBounds(b, { padding: 40, maxZoom: 17, duration: 600 });
    else if (focus) map.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom, duration: 900 });
  };
  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });

  useEffect(() => {
    if (mapRef.current) showRef.current(mapRef.current);
  }, [boundary, lat, lng, focus]);

  const onReady = (map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource("farm", { type: "geojson", data: EMPTY });
    map.addLayer({ id: "farm-fill", type: "fill", source: "farm", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.2 } });
    map.addLayer({ id: "farm-casing", type: "line", source: "farm", paint: { "line-color": MAP_COLORS.white, "line-width": 4 } });
    map.addLayer({ id: "farm-line", type: "line", source: "farm", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
    showRef.current(map);
    return () => {
      mapRef.current = null;
    };
  };
  return <BaseMap onReady={onReady} ariaLabel={t("previewLabel")} className={className} />;
}
