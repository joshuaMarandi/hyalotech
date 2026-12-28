"use client";

import { useCallback, useState } from "react";
import { round6 } from "@/lib/geo";

export type GpsError = "insecure" | "unavailable" | "permission" | "timeout";
export type GpsFix = {
  lat: number;
  lng: number;
  /** Metres, as reported by the device. */
  accuracy: number | null;
  /** Metres above sea level from the GPS, when the device gives one. */
  altitude: number | null;
  altitudeAccuracy: number | null;
};

/** Above this the reading is shown as weak; the user may still keep it. */
export const GPS_GOOD_ACCURACY_M = 25;

function errorOf(e: GeolocationPositionError): GpsError {
  if (e.code === e.PERMISSION_DENIED) return "permission";
  if (e.code === e.TIMEOUT) return "timeout";
  return "unavailable";
}

/**
 * One GPS reading from the device. Checks that the page is on HTTPS (browsers
 * refuse location otherwise) and that location is allowed, waits up to 30 s
 * for a fresh high-accuracy fix, and reports the accuracy. Errors are
 * returned, never swallowed, so the screen can say what went wrong.
 */
export function useGpsFix() {
  const [fixing, setFixing] = useState(false);
  const [error, setError] = useState<GpsError | null>(null);
  const [last, setLast] = useState<GpsFix | null>(null);

  const capture = useCallback((): Promise<GpsFix | null> => {
    setError(null);
    if (typeof window === "undefined") return Promise.resolve(null);
    if (!window.isSecureContext) {
      setError("insecure");
      return Promise.resolve(null);
    }
    if (!("geolocation" in navigator)) {
      setError("unavailable");
      return Promise.resolve(null);
    }
    setFixing(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const c = pos.coords;
          const fix: GpsFix = {
            lat: round6(c.latitude),
            lng: round6(c.longitude),
            accuracy: Number.isFinite(c.accuracy) ? Math.round(c.accuracy) : null,
            altitude: c.altitude !== null && Number.isFinite(c.altitude) ? Math.round(c.altitude * 10) / 10 : null,
            altitudeAccuracy: c.altitudeAccuracy !== null && Number.isFinite(c.altitudeAccuracy) ? Math.round(c.altitudeAccuracy) : null,
          };
          setLast(fix);
          setFixing(false);
          resolve(fix);
        },
        (e) => {
          setError(errorOf(e));
          setFixing(false);
          resolve(null);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
      );
    });
  }, []);

  return { capture, fixing, error, last, clearError: () => setError(null) };
}
