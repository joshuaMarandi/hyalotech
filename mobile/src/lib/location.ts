import { useCallback, useEffect, useRef, useState } from "react";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import { distanceM, round6, type LngLat } from "./geo";
import { supabase } from "./supabase";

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
/** How often a shared walk is sent to the office while walking (same as the web). */
const LIVE_PUSH_MS = 10_000;

export type Walk = {
  walking: boolean;
  points: LngLat[];
  accuracy: number | null;
  /** Latest GPS position while walking, even a weak one that was not recorded. */
  position: LngLat | null;
  /** The walk is being shared live with the office. */
  shared: boolean;
  error: "permission" | "unavailable" | null;
  start: () => Promise<void>;
  stop: () => void;
  /** Adds the current position as a corner (for walking corner to corner) */
  addCorner: () => Promise<void>;
  undo: () => void;
  reset: (points?: LngLat[]) => void;
  /** Stops walking and removes the shared walk (when the farm is saved or the form is left). */
  end: () => void;
};

/** Removes a shared walk; failures are ignored (the server purges it after 12 hours). */
function endShared(id: string) {
  supabase.rpc("live_walk_end", { p_id: id }).then(
    () => undefined,
    () => undefined,
  );
}

/**
 * Records a farm boundary while the officer walks around it, in the
 * foreground only (no background location permission is requested).
 * If a Super Admin has switched live walks on and the phone has signal,
 * the line is shared with the office every 10 seconds (docs/decisions.md D-043).
 */
export function useBoundaryWalk(
  initial: LngLat[] = [],
  opts: { online?: boolean; farmerId?: string | null } = {},
): Walk {
  const [walking, setWalking] = useState(false);
  const [points, setPoints] = useState<LngLat[]>(initial);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [position, setPosition] = useState<LngLat | null>(null);
  const [error, setError] = useState<Walk["error"]>(null);
  const [shared, setShared] = useState(false);
  const sub = useRef<Location.LocationSubscription | null>(null);
  const walkId = useRef<string | null>(null);
  const latest = useRef({ points, position, accuracy, walking, opts });
  useEffect(() => {
    latest.current = { points, position, accuracy, walking, opts };
  });

  const push = useCallback(async () => {
    const id = walkId.current;
    const { points: pts, position: pos, accuracy: acc, walking: w, opts: o } = latest.current;
    if (!id || o.online === false) return;
    const { data, error: err } = await supabase.rpc("live_walk_push", {
      p_id: id,
      p_points: pts.slice(-3000),
      p_lat: pos?.[1] ?? null,
      p_lng: pos?.[0] ?? null,
      p_accuracy: acc,
      p_status: w ? "walking" : "paused",
      p_farmer_id: o.farmerId || null,
    });
    // Switched off or refused: stop sharing this walk.
    if (err || data === false) setShared(false);
  }, []);

  const stop = useCallback(() => {
    sub.current?.remove();
    sub.current = null;
    setWalking(false);
  }, []);

  const end = useCallback(() => {
    stop();
    setPosition(null);
    if (walkId.current) endShared(walkId.current);
    walkId.current = null;
    setShared(false);
  }, [stop]);

  useEffect(
    () => () => {
      sub.current?.remove();
      if (walkId.current) endShared(walkId.current);
    },
    [],
  );

  // Share while walking, and once more when paused.
  useEffect(() => {
    if (!shared) return;
    void push();
    if (!walking) return;
    const timer = setInterval(() => void push(), LIVE_PUSH_MS);
    return () => clearInterval(timer);
  }, [shared, walking, push]);

  const start = useCallback(async () => {
    setError(null);
    if (!(await ensurePermission())) return setError("permission");
    if (!walkId.current) {
      walkId.current = Crypto.randomUUID();
      if (latest.current.opts.online !== false) {
        const { data } = await supabase.rpc("live_walks_enabled").then(
          (r) => r,
          () => ({ data: false }),
        );
        setShared(data === true);
      }
    }
    try {
      sub.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: WALK_SPACING_M, timeInterval: 2000 },
        (l) => {
          const p = toPoint(l);
          setAccuracy(p.accuracy);
          setPosition([p.lng, p.lat]);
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
    setPosition([r.point.lng, r.point.lat]);
    setPoints((prev) => [...prev, [r.point.lng, r.point.lat]]);
  }, []);

  const undo = useCallback(() => setPoints((prev) => prev.slice(0, -1)), []);
  const reset = useCallback((next: LngLat[] = []) => setPoints(next), []);

  return { walking, points, accuracy, position, shared, error, start, stop, addCorner, undo, reset, end };
}
