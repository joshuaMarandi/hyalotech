"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

export const LIVE_WALKS_KEY = "system.live_walks";
/** How often the office view asks for new positions. Phones send every 10 s. */
const REFRESH_MS = 5_000;

export type LiveWalk = {
  id: string;
  officerName: string;
  farmerName: string | null;
  farmerCode: string | null;
  points: [number, number][];
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  status: "walking" | "paused";
  startedAt: string;
  updatedAt: string;
};

function toPoints(value: unknown): [number, number][] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

/** Whether a Super Admin has switched live walks on. */
export function useLiveWalksEnabled() {
  return useQuery({
    queryKey: ["app-setting", LIVE_WALKS_KEY],
    queryFn: async () => {
      const { data, error } = await createClient().from("app_settings").select("value").eq("key", LIVE_WALKS_KEY).maybeSingle();
      if (error) throw error;
      return (data?.value as { enabled?: unknown } | null)?.enabled === true;
    },
  });
}

/** Boundary walks in progress that the user may watch (RLS decides which). */
export function useLiveWalks() {
  const enabled = useLiveWalksEnabled();
  const walks = useQuery({
    queryKey: ["live-walks"],
    enabled: enabled.data === true,
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<LiveWalk[]> => {
      const { data, error } = await createClient()
        .from("live_walks_list")
        .select("id, officer_name, farmer_name, farmer_code, points, lat, lng, accuracy_m, status, started_at, updated_at")
        .order("started_at");
      if (error) throw error;
      return data.map((r) => ({
        id: r.id ?? "",
        officerName: r.officer_name ?? "",
        farmerName: r.farmer_name,
        farmerCode: r.farmer_code,
        points: toPoints(r.points),
        lat: r.lat,
        lng: r.lng,
        accuracy: r.accuracy_m,
        status: r.status === "paused" ? "paused" : "walking",
        startedAt: r.started_at ?? "",
        updatedAt: r.updated_at ?? "",
      }));
    },
  });
  return { enabled: enabled.data === true, walks: walks.data ?? [], isError: walks.isError };
}
