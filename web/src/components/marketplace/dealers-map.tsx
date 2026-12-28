"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { BaseMap, MAP_COLORS } from "@/components/map/base-map";

export type DealerPin = {
  id: string;
  name: string;
  contact: string | null;
  phone: string | null;
  status: string;
  statusLabel: string;
  lat: number;
  lng: number;
};

const SRC = "dealers";
const STATUS_COLOR: Record<string, string> = { active: MAP_COLORS.accent, pending: MAP_COLORS.warning, suspended: "#B91C1C" };

const toGeoJson = (pins: DealerPin[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: pins.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { id: p.id, status: p.status } })),
});

/** The popup is built from DOM nodes so names and phone numbers are never read as HTML. */
function popupNode(p: DealerPin, labels: { contact: string; status: string; open: string }, onOpen: (id: string) => void) {
  const root = document.createElement("div");
  root.className = "space-y-1 text-sm text-slate-900";
  const name = document.createElement("p");
  name.className = "font-semibold";
  name.textContent = p.name;
  root.append(name);
  if (p.contact || p.phone) {
    const c = document.createElement("p");
    c.textContent = `${labels.contact}: ${[p.contact, p.phone].filter(Boolean).join(", ")}`;
    root.append(c);
  }
  const s = document.createElement("p");
  s.textContent = `${labels.status}: ${p.statusLabel}`;
  root.append(s);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mt-1 font-medium text-blue-700 underline";
  b.textContent = labels.open;
  b.addEventListener("click", () => onOpen(p.id));
  root.append(b);
  return root;
}

/** Every dealer with a location as a dot coloured by status; click for details. */
export function DealersMap({
  pins,
  labels,
  onOpen,
  ariaLabel,
}: {
  pins: DealerPin[];
  labels: { contact: string; status: string; open: string };
  onOpen: (id: string) => void;
  ariaLabel: string;
}) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const latest = useRef({ pins, labels, onOpen });
  useEffect(() => {
    latest.current = { pins, labels, onOpen };
  });

  const fit = (map: MapLibreMap, list: DealerPin[]) => {
    if (!list.length) return;
    const b = new maplibregl.LngLatBounds();
    for (const p of list) b.extend([p.lng, p.lat]);
    map.fitBounds(b, { padding: 48, maxZoom: 15, duration: 0 });
  };

  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource(SRC) as GeoJSONSource | undefined;
    if (!map || !src) return;
    src.setData(toGeoJson(pins));
    fit(map, pins);
  }, [pins]);

  const onReady = (map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource(SRC, { type: "geojson", data: toGeoJson(latest.current.pins) });
    const colorExpr: maplibregl.ExpressionSpecification = ["match", ["get", "status"], "pending", STATUS_COLOR.pending, "suspended", STATUS_COLOR.suspended, STATUS_COLOR.active];
    map.addLayer({
      id: "dealers-dot",
      type: "circle",
      source: SRC,
      paint: { "circle-radius": 7, "circle-color": colorExpr, "circle-stroke-color": MAP_COLORS.white, "circle-stroke-width": 2 },
    });
    fit(map, latest.current.pins);
    let popup: maplibregl.Popup | null = null;
    map.on("click", "dealers-dot", (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      const p = latest.current.pins.find((x) => x.id === id);
      if (!p) return;
      popup?.remove();
      popup = new maplibregl.Popup({ offset: 10, maxWidth: "260px" })
        .setLngLat([p.lng, p.lat])
        .setDOMContent(popupNode(p, latest.current.labels, latest.current.onOpen))
        .addTo(map);
    });
    map.on("mouseenter", "dealers-dot", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "dealers-dot", () => (map.getCanvas().style.cursor = ""));
    return () => {
      popup?.remove();
      mapRef.current = null;
    };
  };

  return <BaseMap onReady={onReady} ariaLabel={ariaLabel} className="h-full w-full" />;
}
