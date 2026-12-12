import { useState } from "react";
import { Image, View } from "react-native";
import Svg, { Circle, Line, Polygon, Polyline } from "react-native-svg";
import { T } from "@/components/ui";
import { colors, radius } from "@/theme";
import type { LngLat } from "@/lib/geo";

const TILE = 256;
const MAX_ZOOM = 19;
/** OpenStreetMap's tile policy asks apps to identify themselves. */
const TILE_HEADERS = { "User-Agent": "Hyalotech/1.0 (com.hyalosustainers.hyalotech)" };

/** Web Mercator pixel position at zoom z (the projection map tiles use). */
function project([lng, lat]: LngLat, z: number): [number, number] {
  const scale = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * scale, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale];
}

/**
 * The walked boundary drawn over OpenStreetMap tiles, updating as the
 * officer walks. With no signal the tiles do not load and the outline is
 * drawn on a plain card, so it still works offline.
 */
export function BoundaryPreview({
  points,
  position = null,
  walking = false,
  height = 220,
}: {
  points: LngLat[];
  /** Where the officer is now (while walking). */
  position?: LngLat | null;
  walking?: boolean;
  height?: number;
}) {
  const [width, setWidth] = useState(0);
  const all = position ? [...points, position] : points;
  const padding = 24;

  let content = null;
  if (width > 0 && all.length > 0) {
    // Largest zoom at which everything fits, at most street level.
    let z = MAX_ZOOM;
    for (; z > 2; z--) {
      const px = all.map((p) => project(p, z));
      const w = Math.max(...px.map((p) => p[0])) - Math.min(...px.map((p) => p[0]));
      const h = Math.max(...px.map((p) => p[1])) - Math.min(...px.map((p) => p[1]));
      if (w <= width - padding * 2 && h <= height - padding * 2) break;
    }
    const px = all.map((p) => project(p, z));
    const cx = (Math.max(...px.map((p) => p[0])) + Math.min(...px.map((p) => p[0]))) / 2;
    const cy = (Math.max(...px.map((p) => p[1])) + Math.min(...px.map((p) => p[1]))) / 2;
    const left = cx - width / 2;
    const top = cy - height / 2;
    const xy = (p: LngLat) => {
      const [x, y] = project(p, z);
      return [x - left, y - top] as const;
    };

    const tiles: { key: string; uri: string; x: number; y: number }[] = [];
    const n = 2 ** z;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++)
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${z}/${tx}/${ty}`, uri: `https://tile.openstreetmap.org/${z}/${wx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
      }

    const pts = points.map(xy);
    const str = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const here = position ? xy(position) : pts[pts.length - 1];
    const first = pts[0];
    const last = pts[pts.length - 1];

    content = (
      <>
        {tiles.map((t) => (
          <Image
            key={t.key}
            source={{ uri: t.uri, headers: TILE_HEADERS }}
            style={{ position: "absolute", left: t.x, top: t.y, width: TILE, height: TILE }}
            accessibilityIgnoresInvertColors
          />
        ))}
        <Svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }}>
          {pts.length >= 3 ? (
            <Polygon points={str} fill={colors.accent} fillOpacity={0.15} stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
          ) : pts.length === 2 ? (
            <Polyline points={str} fill="none" stroke={colors.accent} strokeWidth={2.5} />
          ) : null}
          {walking && first && last && here && pts.length >= 2 ? (
            <>
              <Line x1={last[0]} y1={last[1]} x2={here[0]} y2={here[1]} stroke={colors.accent} strokeWidth={2.5} />
              <Line x1={here[0]} y1={here[1]} x2={first[0]} y2={first[1]} stroke={colors.accent} strokeWidth={2} strokeDasharray="6 5" opacity={0.7} />
            </>
          ) : null}
          {pts.length <= 30 ? pts.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={3} fill={colors.accent} />) : null}
          {here ? <Circle cx={here[0]} cy={here[1]} r={7} fill={colors.primary} stroke="#FFFFFF" strokeWidth={3} /> : null}
        </Svg>
        <View style={{ position: "absolute", right: 4, bottom: 2, backgroundColor: "rgba(255,255,255,0.85)", paddingHorizontal: 4, borderRadius: 4 }}>
          <T variant="caption" color={colors.mutedForeground}>
            © OpenStreetMap
          </T>
        </View>
      </>
    );
  }

  if (all.length === 0) return null;

  return (
    <View
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={{ height, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.card, overflow: "hidden" }}
    >
      {content}
    </View>
  );
}
