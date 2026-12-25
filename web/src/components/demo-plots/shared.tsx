"use client";

import type { StatusTone } from "@/components/shared/status-badge";

export const demoStatusTone: Record<string, StatusTone> = {
  draft: "neutral",
  approved: "info",
  established: "info",
  in_progress: "warning",
  harvested: "success",
  closed: "success",
};

/** The browser's position, or null when refused or unavailable (10 s). */
export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)), accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}
