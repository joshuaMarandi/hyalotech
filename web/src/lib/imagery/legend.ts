/**
 * NDVI colours, shared by the tile renderer and the map legend: red for
 * bare or stressed ground, dark green for dense healthy crop. Five steps, so
 * the legend is drawn as blocks (no gradients).
 */
export const NDVI_LEGEND = [
  { from: 0, color: "#A50026" },
  { from: 0.2, color: "#F46D43" },
  { from: 0.4, color: "#FEE08B" },
  { from: 0.6, color: "#A6D96A" },
  { from: 0.8, color: "#1A9850" },
] as const;
