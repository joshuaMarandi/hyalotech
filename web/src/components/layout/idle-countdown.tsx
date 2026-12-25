"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCounts } from "@/components/providers/session-provider";

const WARN_SECONDS = 120;

/**
 * Signs the user out after the minutes set in Settings without any activity.
 * Shows a countdown for the last two minutes. Off when the setting is 0.
 */
export function IdleCountdown() {
  const t = useTranslations("topbar");
  const minutes = useCounts().idle_minutes;
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!minutes || minutes <= 0) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });
    const timer = window.setInterval(() => {
      const remaining = Math.round((last + minutes * 60_000 - Date.now()) / 1000);
      if (remaining <= 0) {
        // Sign-out is a route handler that clears cookies, so it needs a full page load.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/auth/signout?reason=idle");
        return;
      }
      setLeft(remaining <= WARN_SECONDS ? remaining : null);
    }, 1000);
    return () => {
      window.clearInterval(timer);
      for (const e of events) window.removeEventListener(e, touch);
    };
  }, [minutes]);

  if (left === null) return null;
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <span role="timer" aria-live="polite" title={t("idleTitle")} className="flex items-center gap-1 rounded-md bg-warning-bg px-2 py-1 text-xs font-medium text-warning tabular-nums">
      <Timer className="size-3.5" aria-hidden />
      {t("idleIn", { time: text })}
    </span>
  );
}
