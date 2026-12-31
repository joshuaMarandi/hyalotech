"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { tzChildren, tzRegions, tzSearch, type TzItem, type TzLevel } from "./tz-api";

const DAY = 86_400_000;
export type PlaceIds = { region_id: number | null; district_id: number | null; ward_id: number | null; village_id: number | null };

/** The places one level down from `parentUrl` ("root" for the regions); null loads nothing. */
export function useTzItems(parentUrl: string | "root" | null) {
  return useQuery({
    queryKey: ["tz", parentUrl],
    enabled: parentUrl !== null,
    staleTime: DAY,
    gcTime: DAY,
    retry: 2,
    queryFn: () => (parentUrl === "root" ? tzRegions() : tzChildren(parentUrl!)),
  });
}

export function useTzSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ["tz-search", term],
    enabled: term.length >= 2,
    staleTime: DAY,
    retry: 1,
    queryFn: () => tzSearch(term.slice(0, 100), 15),
  });
}

const TABLE: Record<TzLevel, "regions" | "districts" | "wards" | "villages"> = { region: "regions", district: "districts", ward: "wards", street: "villages" };

/** The saved place behind one of the app's ids: its API url (when linked) and name. */
export function useSavedPlace(level: TzLevel, id: number | null) {
  return useQuery({
    queryKey: ["tz-saved", level, id],
    enabled: id !== null,
    staleTime: DAY,
    queryFn: async () => {
      const { data, error } = await createClient().from(TABLE[level]).select("api_url, name").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data ? { url: data.api_url as string | null, name: data.name as string } : null;
    },
  });
}

/** The listed item for a saved place: by url, or by name for places saved before the API. */
export function matchItem(items: TzItem[] | undefined, saved: { url: string | null; name: string } | null | undefined): TzItem | null {
  if (!items || !saved) return null;
  return items.find((i) => i.url === saved.url) ?? (saved.url ? null : (items.find((i) => i.name.toLowerCase() === saved.name.toLowerCase()) ?? null));
}

type ChainItem = { level: TzLevel; url: string | null; name: string };
const ID_OF: Record<TzLevel, keyof PlaceIds> = { region: "region_id", district: "district_id", ward: "ward_id", street: "village_id" };

/**
 * Checks the place on the server and gets the app's ids for it. With a
 * query client, the saved places are remembered for each id, so no level
 * has to look its url up again.
 */
export async function resolvePlace(url: string, streetName?: string | null, qc?: QueryClient): Promise<PlaceIds> {
  const res = await fetch("/api/v1/locations/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, street_name: streetName ?? null }),
  });
  const body = (await res.json().catch(() => null)) as { data?: PlaceIds & { chain?: ChainItem[] }; error?: { message: string } } | null;
  if (!res.ok || !body?.data) throw new Error(body?.error?.message ?? "location");
  const { chain, ...ids } = body.data;
  if (qc && chain) {
    for (const c of chain) {
      const id = ids[ID_OF[c.level]];
      if (id !== null) qc.setQueryData(["tz-saved", c.level, id], { url: c.url, name: c.name });
    }
  }
  return ids;
}
