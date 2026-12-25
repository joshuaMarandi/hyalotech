/**
 * Five-level rating of a soil value against a crop requirement.
 *
 * No imports on purpose, so the Android app can use a verbatim copy.
 *
 *   value < bound_1           -> very_low
 *   value < bound_2           -> low
 *   value <= bound_3          -> moderate
 *   value <= bound_4          -> high
 *   above bound_4             -> very_high
 *
 * No boundaries -> "not_rated". No value -> "not_measured" (never 0).
 */

export const LEVELS = ["very_low", "low", "moderate", "high", "very_high"] as const;
export type Level = (typeof LEVELS)[number];
export type Rating = Level | "not_rated" | "not_measured";

export type Bounds = {
  bound_1: number | null;
  bound_2: number | null;
  bound_3: number | null;
  bound_4: number | null;
};

export function hasBounds(b: Partial<Bounds> | null | undefined): b is Bounds {
  return Boolean(b) && [b!.bound_1, b!.bound_2, b!.bound_3, b!.bound_4].every((v) => typeof v === "number" && Number.isFinite(v));
}

export function rate(value: number | null | undefined, bounds: Partial<Bounds> | null | undefined): Rating {
  if (value === null || value === undefined || !Number.isFinite(value)) return "not_measured";
  if (!hasBounds(bounds)) return "not_rated";
  if (value < bounds.bound_1!) return "very_low";
  if (value < bounds.bound_2!) return "low";
  if (value <= bounds.bound_3!) return "moderate";
  if (value <= bounds.bound_4!) return "high";
  return "very_high";
}

/** 1-5 for a level, so a bar can show how far along the scale the value is. */
export function levelIndex(r: Rating): number | null {
  const i = (LEVELS as readonly string[]).indexOf(r);
  return i < 0 ? null : i + 1;
}

/** Rate for the level from the five application rate columns. */
export function rateForLevel(
  r: Rating,
  rates: { rate_1: number | null; rate_2: number | null; rate_3: number | null; rate_4: number | null; rate_5: number | null },
): number | null {
  const i = levelIndex(r);
  if (i === null) return null;
  return [rates.rate_1, rates.rate_2, rates.rate_3, rates.rate_4, rates.rate_5][i - 1] ?? null;
}

/**
 * Where to draw the marker on a five-band chart, 0 to 1. Each band takes a
 * fifth of the width; the outer bands extend by the width of their neighbour.
 */
export function markerPosition(value: number, b: Bounds): number {
  const edges = [b.bound_1!, b.bound_2!, b.bound_3!, b.bound_4!];
  const lowWidth = edges[1] - edges[0];
  const highWidth = edges[3] - edges[2];
  const stops = [edges[0] - lowWidth, ...edges, edges[3] + highWidth];
  if (value <= stops[0]) return 0;
  if (value >= stops[5]) return 1;
  for (let i = 0; i < 5; i++) {
    if (value <= stops[i + 1]) {
      const span = stops[i + 1] - stops[i] || 1;
      return (i + (value - stops[i]) / span) / 5;
    }
  }
  return 1;
}
