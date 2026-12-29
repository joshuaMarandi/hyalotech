import "server-only";
import { NDVI_LEGEND } from "./legend";

/**
 * Recent satellite imagery (Sentinel-2 L2A: free, about every five days,
 * 10 m pixels). The provider is picked by one setting, IMAGERY_PROVIDER, and
 * only this file knows its addresses, so another provider is a new entry in
 * PROVIDERS and a change of setting. Keys stay on the server: the browser
 * only ever talks to our own /api/v1/imagery routes.
 *
 * Results are cached in memory: the token until it expires, scene lists for
 * six hours, rendered tiles (fixed for a given image date) and NDVI figures
 * for a day.
 */

export type ImageryLayer = "true_color" | "ndvi";
export type Scene = { date: string; cloud: number };
export type NdviPoint = { date: string; mean: number; min: number; max: number; clear: number };
export type Polygon = { type: "Polygon"; coordinates: number[][][] };

type Provider = { label: string; tokenUrl: string; base: string; collection: string; dataType: string };

const PROVIDERS: Record<string, Provider> = {
  // Copernicus Data Space Ecosystem: free account, Sentinel Hub APIs.
  copernicus: {
    label: "Copernicus Data Space (Sentinel-2)",
    tokenUrl: "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token",
    base: "https://sh.dataspace.copernicus.eu",
    collection: "sentinel-2-l2a",
    dataType: "sentinel-2-l2a",
  },
  // Sentinel Hub (Planet): paid plans, same API shape.
  sentinelhub: {
    label: "Sentinel Hub (Sentinel-2)",
    tokenUrl: "https://services.sentinel-hub.com/auth/realms/main/protocol/openid-connect/token",
    base: "https://services.sentinel-hub.com",
    collection: "sentinel-2-l2a",
    dataType: "sentinel-2-l2a",
  },
};

function provider(): Provider | null {
  const id = process.env.IMAGERY_CLIENT_ID;
  const secret = process.env.IMAGERY_CLIENT_SECRET;
  if (!id || !secret) return null;
  const name = (process.env.IMAGERY_PROVIDER || "copernicus").toLowerCase();
  if (name === "none") return null;
  return PROVIDERS[name] ?? null;
}

export function imageryEnabled() {
  return provider() !== null;
}
export function providerLabel() {
  return provider()?.label ?? null;
}

// ---------- small caches ----------

class Lru<V> {
  private m = new Map<string, { v: V; exp: number }>();
  constructor(
    private max: number,
    private ttlMs: number,
  ) {}
  get(k: string) {
    const hit = this.m.get(k);
    if (!hit) return undefined;
    if (hit.exp < Date.now()) {
      this.m.delete(k);
      return undefined;
    }
    this.m.delete(k);
    this.m.set(k, hit);
    return hit.v;
  }
  set(k: string, v: V) {
    this.m.delete(k);
    this.m.set(k, { v, exp: Date.now() + this.ttlMs });
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
}

const sceneCache = new Lru<Scene[]>(500, 6 * 3600_000);
const tileCache = new Lru<ArrayBuffer>(1500, 24 * 3600_000);
const ndviCache = new Lru<NdviPoint[]>(500, 24 * 3600_000);

let token: { value: string; exp: number } | null = null;

async function accessToken(p: Provider): Promise<string> {
  if (token && token.exp > Date.now() + 30_000) return token.value;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: process.env.IMAGERY_CLIENT_ID!,
    client_secret: process.env.IMAGERY_CLIENT_SECRET!,
  });
  const res = await fetch(p.tokenUrl, { method: "POST", body, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new ImageryError("auth", `token ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return token.value;
}

export class ImageryError extends Error {
  constructor(
    public kind: "disabled" | "auth" | "upstream" | "empty",
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string, body: unknown, accept = "application/json", timeoutMs = 30_000): Promise<Response> {
  const p = provider();
  if (!p) throw new ImageryError("disabled", "no imagery provider");
  const send = async () =>
    fetch(`${p.base}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken(p)}`, "Content-Type": "application/json", Accept: accept },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  let res = await send();
  if (res.status === 401) {
    token = null;
    res = await send();
  }
  if (!res.ok) throw new ImageryError("upstream", `${path} ${res.status}`);
  return res;
}

const day = (iso: string) => iso.slice(0, 10);
const isoDaysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();

// ---------- scenes ----------

/**
 * Image dates over the box for the last `days` days, newest first, one entry
 * per day with the lowest cloud cover reported for that day.
 */
export async function searchScenes(bbox: [number, number, number, number], days: number): Promise<Scene[]> {
  const p = provider();
  if (!p) throw new ImageryError("disabled", "no imagery provider");
  const key = `${bbox.map((n) => n.toFixed(2)).join(",")}|${days}|${new Date().toISOString().slice(0, 13)}`;
  const hit = sceneCache.get(key);
  if (hit) return hit;

  const byDay = new Map<string, number>();
  let next: number | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await call("/api/v1/catalog/1.0.0/search", {
      bbox,
      datetime: `${isoDaysAgo(days)}/${new Date().toISOString()}`,
      collections: [p.collection],
      limit: 100,
      fields: { include: ["properties.datetime", "properties.eo:cloud_cover"], exclude: ["assets", "links", "geometry", "bbox"] },
      ...(next !== undefined ? { next } : {}),
    });
    const j = (await res.json()) as {
      features?: { properties?: { datetime?: string; "eo:cloud_cover"?: number } }[];
      context?: { next?: number };
    };
    for (const f of j.features ?? []) {
      const dt = f.properties?.datetime;
      const cc = f.properties?.["eo:cloud_cover"];
      if (!dt || typeof cc !== "number") continue;
      const d = day(dt);
      byDay.set(d, Math.min(byDay.get(d) ?? 101, cc));
    }
    next = j.context?.next;
    if (next === undefined) break;
  }
  const scenes = [...byDay.entries()].map(([date, cloud]) => ({ date, cloud: Math.round(cloud) })).sort((a, b) => (a.date < b.date ? 1 : -1));
  sceneCache.set(key, scenes);
  return scenes;
}

/**
 * The image to show: the newest one under the cloud limit within the recent
 * window; else the newest under the limit at all; else the least cloudy one.
 */
export function pickScene(scenes: Scene[], maxCloud: number, recentDays: number): { scene: Scene; recent: boolean } | null {
  const recentFrom = day(isoDaysAgo(recentDays));
  const clear = scenes.filter((s) => s.cloud <= maxCloud);
  const recent = clear.find((s) => s.date >= recentFrom);
  if (recent) return { scene: recent, recent: true };
  if (clear[0]) return { scene: clear[0], recent: false };
  const least = [...scenes].sort((a, b) => a.cloud - b.cloud || (a.date < b.date ? 1 : -1))[0];
  return least ? { scene: least, recent: false } : null;
}

// ---------- tiles ----------

const TRUE_COLOR = `//VERSION=3
function setup(){return{input:["B02","B03","B04","dataMask"],output:{bands:4}};}
function evaluatePixel(s){return[2.5*s.B04,2.5*s.B03,2.5*s.B02,s.dataMask];}`;

// Clouds, cloud shadows and snow (scene classes 3, 8, 9, 10, 11) are left transparent.
const NDVI_STOPS = NDVI_LEGEND.map((s) => [s.from, s.color] as const);
const NDVI_COLOR = `//VERSION=3
function setup(){return{input:["B04","B08","SCL","dataMask"],output:{bands:4}};}
var st=[${NDVI_STOPS.map((s) => s[0]).join(",")}];
var co=[${NDVI_STOPS.map(([, h]) => `[${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(",")}]`).join(",")}];
function evaluatePixel(s){
  var bad=[3,8,9,10,11].indexOf(s.SCL)>=0;
  var n=(s.B08-s.B04)/(s.B08+s.B04);
  var c=colorBlend(n,st,co);
  return[c[0],c[1],c[2],(s.dataMask&&!bad)?1:0];
}`;

const R = 6378137;
function tileBbox3857(z: number, x: number, y: number): [number, number, number, number] {
  const size = (2 * Math.PI * R) / 2 ** z;
  const minx = -Math.PI * R + x * size;
  const maxy = Math.PI * R - y * size;
  return [minx, maxy - size, minx + size, maxy];
}

export async function renderTile(layer: ImageryLayer, date: string, z: number, x: number, y: number): Promise<ArrayBuffer> {
  const key = `${layer}|${date}|${z}/${x}/${y}`;
  const hit = tileCache.get(key);
  if (hit) return hit;
  const p = provider();
  if (!p) throw new ImageryError("disabled", "no imagery provider");
  const res = await call(
    "/api/v1/process",
    {
      input: {
        bounds: { bbox: tileBbox3857(z, x, y), properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/3857" } },
        data: [{ type: p.dataType, dataFilter: { timeRange: { from: `${date}T00:00:00Z`, to: `${date}T23:59:59Z` }, mosaickingOrder: "leastCC" } }],
      },
      output: { width: 256, height: 256, responses: [{ identifier: "default", format: { type: "image/png" } }] },
      evalscript: layer === "ndvi" ? NDVI_COLOR : TRUE_COLOR,
    },
    "image/png",
  );
  const buf = await res.arrayBuffer();
  tileCache.set(key, buf);
  return buf;
}

// ---------- NDVI inside a boundary ----------

const NDVI_STATS = `//VERSION=3
function setup(){return{input:[{bands:["B04","B08","SCL","dataMask"]}],output:[{id:"ndvi",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}]};}
function evaluatePixel(s){
  var n=(s.B08-s.B04)/(s.B08+s.B04);
  var ok=s.dataMask===1&&[3,8,9,10,11].indexOf(s.SCL)<0&&isFinite(n);
  return{ndvi:[n],dataMask:[ok?1:0]};
}`;

/**
 * Average NDVI inside the polygon for every image day in the window. A day
 * counts only when at least half of the area is clear of cloud.
 */
export async function ndviSeries(cacheKey: string, polygon: Polygon, days: number): Promise<NdviPoint[]> {
  const key = `${cacheKey}|${days}|${new Date().toISOString().slice(0, 10)}`;
  const hit = ndviCache.get(key);
  if (hit) return hit;
  const p = provider();
  if (!p) throw new ImageryError("disabled", "no imagery provider");
  const res = await call(
    "/api/v1/statistics",
    {
      input: {
        bounds: { geometry: polygon, properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" } },
        data: [{ type: p.dataType, dataFilter: { mosaickingOrder: "leastCC" } }],
      },
      aggregation: {
        timeRange: { from: isoDaysAgo(days), to: new Date().toISOString() },
        aggregationInterval: { of: "P1D" },
        // About 10 m, in degrees (the polygon is in longitude/latitude).
        resx: 0.0001,
        resy: 0.0001,
        evalscript: NDVI_STATS,
      },
    },
    "application/json",
    60_000,
  );
  const j = (await res.json()) as {
    data?: {
      interval: { from: string };
      outputs?: { ndvi?: { bands?: { B0?: { stats?: { mean?: number | string; min?: number | string; max?: number | string; sampleCount?: number; noDataCount?: number } } } } };
    }[];
  };
  const out: NdviPoint[] = [];
  for (const d of j.data ?? []) {
    const s = d.outputs?.ndvi?.bands?.B0?.stats;
    if (!s || !s.sampleCount) continue;
    const clear = 1 - (s.noDataCount ?? 0) / s.sampleCount;
    const mean = Number(s.mean);
    if (clear < 0.5 || !Number.isFinite(mean)) continue;
    out.push({ date: day(d.interval.from), mean: round3(mean), min: round3(Number(s.min)), max: round3(Number(s.max)), clear: Math.round(clear * 100) });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : 1));
  ndviCache.set(key, out);
  return out;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ---------- per-user limits ----------

const hits = new Map<string, number[]>();
/** True when the caller is still under `max` calls in the last `windowMs`. */
export function underLimit(bucket: string, max: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(bucket) ?? []).filter((t) => t > now - windowMs);
  if (list.length >= max) {
    hits.set(bucket, list);
    return false;
  }
  list.push(now);
  hits.set(bucket, list);
  if (hits.size > 5000) hits.clear();
  return true;
}
