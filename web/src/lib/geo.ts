import type { GeoJsonPolygon } from "@/lib/types";

const R = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;

/** Area of a ring in square metres on the WGS84 sphere (same method as SQL geojson_area_ha). */
function ringArea(ring: number[][]): number {
  const n = ring.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const lo = ring[i];
    const mi = ring[(i + 1) % n];
    const up = ring[(i + 2) % n];
    total += (rad(up[0]) - rad(lo[0])) * Math.sin(rad(mi[1]));
  }
  return Math.abs((total * R * R) / 2);
}

export function polygonAreaHa(poly: GeoJsonPolygon | null | undefined): number {
  if (!poly?.coordinates?.length) return 0;
  const [outer, ...holes] = poly.coordinates;
  return (ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0)) / 10000;
}

/** Builds a closed polygon from clicked points [lng, lat]. */
export function toPolygon(points: [number, number][]): GeoJsonPolygon | null {
  if (points.length < 3) return null;
  const ring = points.map(([lng, lat]) => [round6(lng), round6(lat)]);
  ring.push([...ring[0]]);
  return { type: "Polygon", coordinates: [ring] };
}

/** Open ring (without the closing point) of a polygon, for editing. */
export function fromPolygon(poly: GeoJsonPolygon | null | undefined): [number, number][] {
  const ring = poly?.coordinates?.[0] ?? [];
  return ring.slice(0, Math.max(0, ring.length - 1)).map(([lng, lat]) => [lng, lat]);
}

export function centroid(points: [number, number][]): [number, number] | null {
  if (!points.length) return null;
  const s = points.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]);
  return [round6(s[0] / points.length), round6(s[1] / points.length)];
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function isPolygon(value: unknown): value is GeoJsonPolygon {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "Polygon" &&
    Array.isArray((value as { coordinates?: unknown }).coordinates)
  );
}

/** Tanzania bounds used for map framing and GPS validation (matches DB checks). */
export const TZ_BOUNDS: [[number, number], [number, number]] = [
  [29, -12.5],
  [41, -0.5],
];
export const TZ_CENTER: [number, number] = [35.0, -6.4];

/** Distance in metres between two [lng, lat] points (haversine). Mirrors mobile/src/lib/geo.ts. */
export function distanceM(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Closed ring approximating a circle of radiusM around [lng, lat], for GPS accuracy rings. */
export function circleRing(center: [number, number], radiusM: number, steps = 48): [number, number][] {
  const [lng, lat] = center;
  const dLat = (radiusM / R) * (180 / Math.PI);
  const dLng = dLat / Math.max(Math.cos(rad(lat)), 1e-6);
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}

/** Area units. Farm and plot areas are shown in acres, with square metres on request. */
export const M2_PER_ACRE = 4046.8564224;
export const M2_PER_HA = 10000;
export const haToAcres = (ha: number) => (ha * M2_PER_HA) / M2_PER_ACRE;
export const acresToHa = (acres: number) => (acres * M2_PER_ACRE) / M2_PER_HA;
export const polygonAreaM2 = (poly: GeoJsonPolygon | null | undefined) => polygonAreaHa(poly) * M2_PER_HA;
