import { useCallback, useEffect, useState } from "react";
import { getMeta, parse, setMeta } from "./db";

/**
 * Data that only the server has (orders, loans, profit and loss). The last
 * answer is kept on the phone, so the screen still shows it, marked as
 * saved, when there is no signal.
 */
export function useOnline<T>(key: string | null, fetcher: () => Promise<T>) {
  const cacheKey = key ? `cache:${key}` : null;
  const [data, setData] = useState<T | null>(() => (cacheKey ? parse<{ at: string; data: T } | null>(getMeta(cacheKey), null)?.data ?? null : null));
  const [savedAt, setSavedAt] = useState<string | null>(() => (cacheKey ? parse<{ at: string } | null>(getMeta(cacheKey), null)?.at ?? null : null));
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(() => {
    if (!cacheKey) return;
    setLoading(true);
    fetcher()
      .then((fresh) => {
        const at = new Date().toISOString();
        setMeta(cacheKey, JSON.stringify({ at, data: fresh }));
        setData(fresh);
        setSavedAt(at);
        setOffline(false);
      })
      .catch(() => setOffline(true))
      .finally(() => setLoading(false));
    // The fetcher is recreated each render; the key identifies the data, so it is left out.
  }, [cacheKey]);

  useEffect(refresh, [refresh]);
  return { data, savedAt, offline, loading, refresh };
}
