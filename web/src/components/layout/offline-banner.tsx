"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";

const subscribe = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

/** Thin banner while the browser has no connection. */
export function OfflineBanner() {
  const t = useTranslations("topbar");
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  if (!offline) return null;
  return (
    <div role="status" className="no-print flex items-center justify-center gap-2 bg-warning-bg px-4 py-1.5 text-xs font-medium text-warning">
      <WifiOff className="size-3.5" aria-hidden />
      {t("offline")}
    </div>
  );
}
