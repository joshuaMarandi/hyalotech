"use client";

import { useQuery } from "@tanstack/react-query";

export type AreaLevel = "region" | "district" | "ward";
export type AreaCentre = { lat: number; lng: number; zoom: number };

/** Centre of a region, district or ward (looked up once on the server, then kept). */
export function useAreaCentre(level: AreaLevel | null, id: number | null) {
  return useQuery({
    queryKey: ["area-centre", level, id],
    enabled: Boolean(level && id),
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<AreaCentre | null> => {
      const res = await fetch(`/api/v1/geo/centre?level=${level}&id=${id}`);
      if (!res.ok) return null;
      const body = (await res.json()) as { data: AreaCentre };
      return body.data;
    },
  });
}

/** The most specific of ward, district and region that has been picked. */
export function deepestArea(v: { region_id: number | null; district_id: number | null; ward_id: number | null }): [AreaLevel | null, number | null] {
  if (v.ward_id) return ["ward", v.ward_id];
  if (v.district_id) return ["district", v.district_id];
  if (v.region_id) return ["region", v.region_id];
  return [null, null];
}
