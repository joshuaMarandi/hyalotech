// Mirrors web/src/lib/geo.ts (same spherical area method as SQL geojson_area_ha).
export type Polygon = { type: "Polygon"; coordinates: number[][][] };
export type LngLat = [number, number];

const R = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;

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

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function polygonAreaHa(poly: Polygon | null | undefined): number {
  if (!poly?.coordinates?.length) return 0;
  const [outer, ...holes] = poly.coordinates;
  return (ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0)) / 10000;
}

/** Closed polygon from walked points [lng, lat]; null below three points. */
export function toPolygon(points: LngLat[]): Polygon | null {
  if (points.length < 3) return null;
  const ring = points.map(([lng, lat]) => [round6(lng), round6(lat)]);
  ring.push([...ring[0]]);
  return { type: "Polygon", coordinates: [ring] };
}

export function fromPolygon(poly: Polygon | null | undefined): LngLat[] {
  const ring = poly?.coordinates?.[0] ?? [];
  return ring.slice(0, Math.max(0, ring.length - 1)).map(([lng, lat]) => [lng, lat]);
}

/** Distance in metres between two points (haversine). */
export function distanceM(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Tanzania bounds, matching the database GPS checks. */
export function inTanzania(lat: number, lng: number): boolean {
  return lat >= -12.5 && lat <= -0.5 && lng >= 29 && lng <= 41;
}
