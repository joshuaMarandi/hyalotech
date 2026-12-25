"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Thin bar at the top of the window while a page is loading. Starts when an
 * in-app link is clicked and finishes when the new address is shown.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      setState("loading");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    // The address changed: the page arrived.
    setState((s) => (s === "loading" ? "done" : s));
    const timer = window.setTimeout(() => setState((s) => (s === "done" ? "idle" : s)), 400);
    return () => window.clearTimeout(timer);
  }, [pathname, search]);

  if (state === "idle") return null;
  return (
    <div aria-hidden className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5">
      <div
        className={
          state === "loading"
            ? "h-full w-2/3 bg-brand-accent transition-[width] duration-[8s] ease-out"
            : "h-full w-full bg-brand-accent opacity-0 transition-[width,opacity] duration-300"
        }
      />
    </div>
  );
}
