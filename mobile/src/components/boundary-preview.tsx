import { View } from "react-native";
import Svg, { Circle, Polygon, Polyline } from "react-native-svg";
import { colors, radius } from "@/theme";
import type { LngLat } from "@/lib/geo";

/** Outline of a walked boundary, scaled to fit; no map tiles needed offline. */
export function BoundaryPreview({ points, height = 180 }: { points: LngLat[]; height?: number }) {
  const width = 320;
  const padding = 16;
  if (points.length === 0) return null;
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const minX = Math.min(...lngs);
  const maxX = Math.max(...lngs);
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  // Keep the shape's proportions: one degree of longitude is shorter than one of latitude away from the equator.
  const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxX - minX) * kx, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const xy = points.map(([lng, lat]) => [padding + (lng - minX) * kx * scale, height - padding - (lat - minY) * scale] as const);
  const str = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];

  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.card, overflow: "hidden" }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {points.length >= 3 ? (
          <Polygon points={str} fill={colors.accent} fillOpacity={0.12} stroke={colors.accent} strokeWidth={2} strokeLinejoin="round" />
        ) : (
          <Polyline points={str} fill="none" stroke={colors.accent} strokeWidth={2} />
        )}
        {xy.map(([x, y], i) => (
          <Circle key={i} cx={x} cy={y} r={3} fill={colors.accent} />
        ))}
        <Circle cx={last[0]} cy={last[1]} r={6} fill={colors.primary} stroke="#FFFFFF" strokeWidth={2} />
      </Svg>
    </View>
  );
}
