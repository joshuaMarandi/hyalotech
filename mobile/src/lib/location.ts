import { useCallback, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import { distanceM, round6, type LngLat } from "./geo";

export type Point = { lat: number; lng: number; accuracy: number | null };
export type PointResult = { point: Point } | { error: "permission" | "unavailable" };

async function ensurePermission(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  const asked = await Location.requestForegroundPermissionsAsync();
  return asked.granted;
}

const toPoint = (l: Location.LocationObject): Point => ({
  lat: round6(l.coords.latitude),
  lng: round6(l.coords.longitude),
  accuracy: l.coords.accuracy != null ? Math.round(l.coords.accuracy) : null,
});

/** One GPS fix with high accuracy (no network needed; can take a few seconds outdoors). */
export async function capturePoint(): Promise<PointResult> {
  if (!(await ensurePermission())) return { error: "permission" };
  try {
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
    return { point: toPoint(l) };
  } catch {
    return { error: "unavailable" };
  }
}

/** Minimum spacing between recorded boundary points while walking. */
const WALK_SPACING_M = 3;

export type Walk = {
  walking: boolean;
  points: LngLat[];
  accuracy: number | null;
  error: "permission" | "unavailable" | null;
  start: () => Promise<void>;
  stop: () => void;
  /** Adds the current position as a corner (for walking corner to corner) */
  addCorner: () => Promise<void>;
  undo: () => void;
  reset: (points?: LngLat[]) => void;
};

/**
 * Records a farm boundary while the officer walks around it, in the
 * foreground only (no background location permission is requested).
 */
export function useBoundaryWalk(initial: LngLat[] = []): Walk {
  const [walking, setWalking] = useState(false);
  const [points, setPoints] = useState<LngLat[]>(initial);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState<Walk["error"]>(null);
  const sub = useRef<Location.LocationSubscription | null>(null);

  const stop = useCallback(() => {
    sub.current?.remove();
    sub.current = null;
    setWalking(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    setError(null);
    if (!(await ensurePermission())) return setError("permission");
    try {
      sub.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: WALK_SPACING_M, timeInterval: 2000 },
        (l) => {
          const p = toPoint(l);
          setAccuracy(p.accuracy);
          // Ignore poor fixes; they make the outline jagged.
          if (p.accuracy !== null && p.accuracy > 25) return;
          setPoints((prev) => {
            const last = prev[prev.length - 1];
            const next: LngLat = [p.lng, p.lat];
            return last && distanceM(last, next) < WALK_SPACING_M ? prev : [...prev, next];
          });
        },
      );
      setWalking(true);
    } catch {
      setError("unavailable");
    }
  }, []);

  const addCorner = useCallback(async () => {
    const r = await capturePoint();
    if ("error" in r) return setError(r.error);
    setAccuracy(r.point.accuracy);
    setPoints((prev) => [...prev, [r.point.lng, r.point.lat]]);
  }, []);

  const undo = useCallback(() => setPoints((prev) => prev.slice(0, -1)), []);
  const reset = useCallback((next: LngLat[] = []) => setPoints(next), []);

  return { walking, points, accuracy, error, start, stop, addCorner, undo, reset };
}
