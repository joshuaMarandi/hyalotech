"use client";

import * as maplibregl from "maplibre-gl";
import { type Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import type { GeoJsonPolygon } from "@/lib/types";
import { BaseMap, MAP_COLORS } from "./base-map";

/** Read-only map of one farm's boundary and GPS point. */
export function FarmPreviewMap({ boundary, lat, lng }: { boundary: GeoJsonPolygon | null; lat: number | null; lng: number | null }) {
  const t = useTranslations("map");
  const onReady = (map: MapLibreMap) => {
    const bounds = new maplibregl.LngLatBounds();
    if (boundary) {
      map.addSource("farm", { type: "geojson", data: { type: "Feature", properties: {}, geometry: boundary } });
      map.addLayer({ id: "farm-fill", type: "fill", source: "farm", paint: { "fill-color": MAP_COLORS.accent, "fill-opacity": 0.15 } });
      map.addLayer({ id: "farm-line", type: "line", source: "farm", paint: { "line-color": MAP_COLORS.accent, "line-width": 2 } });
      boundary.coordinates[0].forEach(([x, y]) => bounds.extend([x, y]));
    }
    if (lat !== null && lng !== null) {
      new maplibregl.Marker({ color: MAP_COLORS.primary }).setLngLat([lng, lat]).addTo(map);
      bounds.extend([lng, lat]);
    }
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 40, maxZoom: 17, duration: 0 });
  };
  return <BaseMap onReady={onReady} ariaLabel={t("previewLabel")} imagery />;
}
