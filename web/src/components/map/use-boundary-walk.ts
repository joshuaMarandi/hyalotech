"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { round6 } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";

/** Same rules as the Android app (mobile/src/lib/location.ts). */
export const WALK_SPACING_M = 3;
export const WALK_MAX_ACCURACY_M = 25;
/** How often a shared walk is sent to the office while walking. */
const LIVE_PUSH_MS = 10_000;

export type WalkState = "idle" | "walking" | "paused";
export type WalkError = "insecure" | "unavailable" | "permission" | "timeout";
export type WalkPosition = { lng: number; lat: number; accuracy: number | null };

type WakeLockLike = { release: () => Promise<void> };
type NavigatorWithWakeLock = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockLike> } };

/** Removes a shared walk. The request only runs once awaited or then-ed. */
function endShared(id: string) {
  createClient()
    .rpc("live_walk_end", { p_id: id })
    .then(
      () => undefined,
      () => undefined,
    );
}

function errorOf(e: GeolocationPositionError): WalkError {
  if (e.code === e.PERMISSION_DENIED) return "permission";
  if (e.code === e.TIMEOUT) return "timeout";
  return "unavailable";
}

/**
 * Records a farm boundary in the browser while the officer walks around it.
 * Points go through `append` (the editor owns the point list). The screen is
 * kept on while walking where the browser allows it, and, if a Super Admin
 * has switched live walks on, the line is shared with the office every 10 s.
 */
export function useBoundaryWalk({
  points,
  append,
  farmerId,
}: {
  points: [number, number][];
  /** Adds a point; when minSpacing is given, skips it if closer than that to the last point. */
  append: (p: [number, number], minSpacing?: number) => void;
  farmerId?: string | null;
}) {
  const [state, setState] = useState<WalkState>("idle");
  const [position, setPosition] = useState<WalkPosition | null>(null);
  const [error, setError] = useState<WalkError | null>(null);
  const [shared, setShared] = useState(false);
  const [keepAwake, setKeepAwake] = useState<boolean | null>(null);

  const watchId = useRef<number | null>(null);
  const wakeLock = useRef<WakeLockLike | null>(null);
  const walkId = useRef<string | null>(null);
  const live = useRef(false);
  const latest = useRef({ points, position, state, farmerId, append });
  useEffect(() => {
    latest.current = { points, position, state, farmerId, append };
  });

  const lockScreen = useCallback(async () => {
    const nav = navigator as NavigatorWithWakeLock;
    if (!nav.wakeLock) return setKeepAwake(false);
    try {
      wakeLock.current = await nav.wakeLock.request("screen");
      setKeepAwake(true);
    } catch {
      setKeepAwake(false);
    }
  }, []);

  const unlockScreen = useCallback(() => {
    void wakeLock.current?.release().catch(() => undefined);
    wakeLock.current = null;
  }, []);

  const stopWatch = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const push = useCallback(async () => {
    if (!live.current || !walkId.current) return;
    const { points: pts, position: pos, state: st, farmerId: farmer } = latest.current;
    if (st === "idle") return;
    const { data, error: err } = await createClient().rpc("live_walk_push", {
      p_id: walkId.current,
      p_points: pts.slice(-3000),
      p_lat: pos?.lat ?? null,
      p_lng: pos?.lng ?? null,
      p_accuracy: pos?.accuracy ?? null,
      p_status: st,
      p_farmer_id: farmer || null,
    });
    // Switched off (false) or refused: stop sharing for this walk.
    if (err || data === false) {
      live.current = false;
      setShared(false);
    }
  }, []);

  const onFix = useCallback((pos: GeolocationPosition) => {
    const p: WalkPosition = {
      lng: round6(pos.coords.longitude),
      lat: round6(pos.coords.latitude),
      accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    };
    setPosition(p);
    setError(null);
    // Poor fixes make the outline jagged.
    if (p.accuracy !== null && p.accuracy > WALK_MAX_ACCURACY_M) return;
    latest.current.append([p.lng, p.lat], WALK_SPACING_M);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!window.isSecureContext) return setError("insecure");
    if (!("geolocation" in navigator)) return setError("unavailable");
    stopWatch();
    watchId.current = navigator.geolocation.watchPosition(onFix, (e) => setError(errorOf(e)), {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 30_000,
    });
    setState("walking");
    void lockScreen();
    if (!walkId.current) {
      walkId.current = crypto.randomUUID();
      const { data } = await createClient().rpc("live_walks_enabled");
      live.current = data === true;
      setShared(live.current);
    }
  }, [lockScreen, onFix, stopWatch]);

  const pause = useCallback(() => {
    stopWatch();
    unlockScreen();
    setState("paused");
  }, [stopWatch, unlockScreen]);

  /** Stops walking and removes the shared walk; the points stay in the editor. */
  const finish = useCallback(() => {
    stopWatch();
    unlockScreen();
    setState("idle");
    setPosition(null);
    if (walkId.current && live.current) endShared(walkId.current);
    walkId.current = null;
    live.current = false;
    setShared(false);
  }, [stopWatch, unlockScreen]);

  /** One fix added as a corner, for walking corner to corner. */
  const addCorner = useCallback(() => {
    setError(null);
    if (!window.isSecureContext) return setError("insecure");
    if (!("geolocation" in navigator)) return setError("unavailable");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: [number, number] = [round6(pos.coords.longitude), round6(pos.coords.latitude)];
        setPosition({ lng: p[0], lat: p[1], accuracy: Math.round(pos.coords.accuracy) });
        latest.current.append(p);
      },
      (e) => setError(errorOf(e)),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
  }, []);

  // Share the walk while it is in progress, and once more when paused.
  useEffect(() => {
    if (!shared || state === "idle") return;
    void push();
    if (state !== "walking") return;
    const timer = setInterval(() => void push(), LIVE_PUSH_MS);
    return () => clearInterval(timer);
  }, [shared, state, push]);

  // The browser drops the screen lock when the tab is hidden; take it back.
  useEffect(() => {
    if (state !== "walking") return;
    const onVisible = () => document.visibilityState === "visible" && void lockScreen();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [state, lockScreen]);

  // Leaving the form ends the walk.
  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      void wakeLock.current?.release().catch(() => undefined);
      if (walkId.current && live.current) endShared(walkId.current);
    },
    [],
  );

  return { state, position, error, shared, keepAwake, start, pause, finish, addCorner };
}
