import "server-only";

const hits = new Map<string, number[]>();

/** True when the caller is still under `max` calls in the last `windowMs` (per server process). */
export function underLimit(bucket: string, max: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(bucket) ?? []).filter((t) => t > now - windowMs);
  if (list.length >= max) {
    hits.set(bucket, list);
    return false;
  }
  list.push(now);
  hits.set(bucket, list);
  if (hits.size > 5000) hits.clear();
  return true;
}
