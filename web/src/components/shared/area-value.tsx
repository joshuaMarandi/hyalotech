"use client";

import { useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { M2_PER_ACRE } from "@/lib/geo";
import { cn } from "@/lib/utils";

export type AreaUnit = "acres" | "m2";
const KEY = "hyalo.area.unit";
const EVENT = "hyalo-area-unit";

function read(): AreaUnit {
  try {
    return localStorage.getItem(KEY) === "m2" ? "m2" : "acres";
  } catch {
    return "acres";
  }
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The unit picked for areas (acres by default), shared by every area on the page and remembered. */
export function useAreaUnit(): [AreaUnit, (u: AreaUnit) => void] {
  const unit = useSyncExternalStore(subscribe, read, () => "acres" as AreaUnit);
  const set = (u: AreaUnit) => {
    try {
      localStorage.setItem(KEY, u);
    } catch {
      // Private browsing: the choice lasts for this page only.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [unit, set];
}

/** Formats an area given in square metres in the chosen unit. */
export function useFormatArea() {
  const format = useFormatter();
  const t = useTranslations("area");
  const [unit] = useAreaUnit();
  return (m2: number | null | undefined, u: AreaUnit = unit) => {
    if (m2 === null || m2 === undefined || !Number.isFinite(m2)) return "";
    return u === "m2"
      ? t("m2", { n: format.number(m2, { maximumFractionDigits: 0 }) })
      : t("acres", { n: format.number(m2 / M2_PER_ACRE, { maximumFractionDigits: 2 }) });
  };
}

/**
 * An area in acres, or square metres. The small button switches the unit
 * everywhere at once.
 */
export function AreaValue({ m2, className, toggle = true }: { m2: number | null | undefined; className?: string; toggle?: boolean }) {
  const t = useTranslations("area");
  const [unit, setUnit] = useAreaUnit();
  const formatArea = useFormatArea();
  if (m2 === null || m2 === undefined || !Number.isFinite(m2)) return null;
  const next: AreaUnit = unit === "acres" ? "m2" : "acres";
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums", className)}>
      {formatArea(m2)}
      {toggle ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setUnit(next);
          }}
          className="rounded border px-1 text-[10px] leading-4 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          title={t(next === "m2" ? "showM2" : "showAcres")}
          aria-label={t(next === "m2" ? "showM2" : "showAcres")}
        >
          {t(next === "m2" ? "m2Short" : "acresShort")}
        </button>
      ) : null}
    </span>
  );
}
