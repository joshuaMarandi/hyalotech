"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

type PageInfo = { title?: React.ReactNode; description?: React.ReactNode; record?: string; path: string };
type PageContextValue = { info: PageInfo; setInfo: (update: (info: PageInfo) => PageInfo) => void };

const PageContext = createContext<PageContextValue | null>(null);

/**
 * Carries the page title, its explanation and the open record's name up to
 * the top bar. Values belong to the path that set them, so a stale title is
 * never shown on the next page.
 */
export function PageProvider({ children }: { children: React.ReactNode }) {
  const [info, setInfo] = useState<PageInfo>({ path: "" });
  return <PageContext.Provider value={{ info, setInfo }}>{children}</PageContext.Provider>;
}

export function usePageInfo(): Omit<PageInfo, "path"> {
  const ctx = useContext(PageContext);
  const pathname = usePathname();
  if (!ctx || ctx.info.path !== pathname) return {};
  return ctx.info;
}

function useSetPage(values: Partial<Omit<PageInfo, "path">>, keys: (keyof Omit<PageInfo, "path">)[]) {
  const ctx = useContext(PageContext);
  const pathname = usePathname();
  const setInfo = ctx?.setInfo;
  useEffect(() => {
    if (!setInfo) return;
    setInfo((old) => {
      const base = old.path === pathname ? old : { path: pathname };
      return { ...base, ...values, path: pathname };
    });
    return () => {
      setInfo((old) => {
        if (old.path !== pathname) return old;
        const next = { ...old };
        for (const k of keys) delete next[k];
        return next;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- values are compared by their parts below
  }, [setInfo, pathname, values.title, values.description, values.record]);
}

/** Sends the page title and explanation to the top bar. Renders nothing. */
export function SetPageTitle({ title, description }: { title: React.ReactNode; description?: React.ReactNode }) {
  useSetPage({ title, description }, ["title", "description"]);
  return null;
}

/** Registers the open record's name as the last breadcrumb. Renders nothing. */
export function RecordTitle({ name }: { name: string | null | undefined }) {
  useSetPage({ record: name ?? undefined }, ["record"]);
  return null;
}

const TOOLS_ID = "header-tools";
const subscribe = () => () => {};

/** Puts its children in the top bar's tools slot (date filter, page controls). */
export function HeaderTools({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const target = mounted ? document.getElementById(TOOLS_ID) : null;
  return target ? createPortal(children, target) : null;
}

/** The slot itself, placed in the top bar. */
export function HeaderToolsSlot() {
  return <div id={TOOLS_ID} className="flex items-center gap-2 empty:hidden" />;
}
