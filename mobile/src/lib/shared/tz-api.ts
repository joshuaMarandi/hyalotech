// GENERATED from web/src/lib/locations/tz-api.ts by scripts/sync-shared.mjs. Do not edit here.
/**
 * Tanzania Locations API by NOTE TZ (https://tzlocations.note.co.tz):
 * regions, districts, wards, streets (mtaa, village or shehia) and post
 * codes. Read-only JSON, no key, callable from the browser and the server.
 * Places are identified by their url, never by name (names repeat), and the
 * next level is always the item's url plus "/districts", "/wards" or
 * "/streets". The data rarely changes, so answers are kept for a day.
 * Credit is required by the terms: see TZ_CREDIT.
 */
export const TZ_BASE = "https://tzlocations.note.co.tz";
export const TZ_CREDIT = { href: "https://tzlocations.note.co.tz", text: "Location data: Tanzania Locations API by NOTE TZ" } as const;

export type TzLevel = "region" | "district" | "ward" | "street";
export type TzItem = { slug: string; name: string; url: string; post_code?: string | null; places?: string[] };
export type TzParent = { level: TzLevel; slug: string; name: string };
export type TzDetail = TzItem & { level: TzLevel; parents: TzParent[] };
export type TzSearchHit = { level: TzLevel | "place"; name: string; post_code?: string | null; parents: TzParent[]; url: string };

export const CHILD: Record<Exclude<TzLevel, "street">, string> = { region: "/districts", district: "/wards", ward: "/streets" };

/** The url's level, from its shape; null when it is not a location url. */
export function levelOf(url: string): TzLevel | null {
  if (/^\/regions\/[a-z0-9-]+$/.test(url)) return "region";
  if (/^\/regions\/[a-z0-9-]+\/districts\/[a-z0-9-]+$/.test(url)) return "district";
  if (/^\/regions\/[a-z0-9-]+\/districts\/[a-z0-9-]+\/wards\/[a-z0-9-]+$/.test(url)) return "ward";
  if (/^\/regions\/[a-z0-9-]+\/districts\/[a-z0-9-]+\/wards\/[a-z0-9-]+\/streets\/[a-z0-9-]+$/.test(url)) return "street";
  return null;
}

/** The urls of an item and the levels above it, cut from the item's own url. */
export function ancestorUrls(url: string): string[] {
  const parts = url.split("/").filter(Boolean);
  const out: string[] = [];
  for (let i = 2; i <= parts.length; i += 2) out.push(`/${parts.slice(0, i).join("/")}`);
  return out;
}

export class TzApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const memory = new Map<string, { at: number; value: unknown }>();
const DAY = 86_400_000;

/** GET one API path, kept for a day; on 429 it waits and tries again. */
export async function tzGet<T>(path: string, init?: { signal?: AbortSignal }): Promise<T> {
  const hit = memory.get(path);
  if (hit && Date.now() - hit.at < DAY) return hit.value as T;
  let last: TzApiError | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 600 * attempt));
    let res: Response;
    // A plain timer: AbortSignal.timeout is missing on some phones.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    init?.signal?.addEventListener("abort", () => ctrl.abort());
    try {
      res = await fetch(`${TZ_BASE}${path}`, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    } catch {
      clearTimeout(timer);
      last = new TzApiError(0, "The location service could not be reached");
      continue;
    }
    clearTimeout(timer);
    if (res.status === 429 || res.status >= 500) {
      last = new TzApiError(res.status, "The location service is busy");
      continue;
    }
    const body = (await res.json().catch(() => null)) as T | { detail?: unknown } | null;
    if (!res.ok) throw new TzApiError(res.status, typeof (body as { detail?: unknown })?.detail === "string" ? String((body as { detail: string }).detail) : "Not found");
    if (memory.size > 3000) memory.clear();
    memory.set(path, { at: Date.now(), value: body });
    return body as T;
  }
  throw last ?? new TzApiError(0, "The location service could not be reached");
}

export const tzRegions = () => tzGet<TzItem[]>("/regions");
export const tzChildren = (url: string) => {
  const level = levelOf(url);
  if (!level || level === "street") return Promise.resolve([] as TzItem[]);
  return tzGet<TzItem[]>(`${url}${CHILD[level]}`);
};
export const tzSearch = (q: string, limit = 20) => tzGet<TzSearchHit[]>(`/search?q=${encodeURIComponent(q)}&limit=${limit}`);
