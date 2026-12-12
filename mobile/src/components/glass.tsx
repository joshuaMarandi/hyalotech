// The glass look for the Android app (D-051): a deep navy (or pale blue) page
// with two soft brand glows, drawn once behind each screen. Gradients are
// defined only here and in theme.ts; screens use Backdrop and the Card glass
// surface instead of their own.
import type React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { colors } from "@/theme";

export function Backdrop() {
  const o = Number(colors.glowOpacity);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="glowTop" cx="0%" cy="0%" rx="90%" ry="55%" fx="0%" fy="0%">
            <Stop offset="0" stopColor={colors.glow1} stopOpacity={o} />
            <Stop offset="1" stopColor={colors.glow1} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="glowBottom" cx="100%" cy="100%" rx="90%" ry="50%" fx="100%" fy="100%">
            <Stop offset="0" stopColor={colors.glow2} stopOpacity={o * 0.8} />
            <Stop offset="1" stopColor={colors.glow2} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={colors.background} />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glowTop)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glowBottom)" />
      </Svg>
    </View>
  );
}

/** Translucent panel surface with a hairline light edge. */
export const glassSurface = {
  backgroundColor: colors.glass,
  borderColor: colors.glassBorder,
  borderWidth: 1,
} as const;

/** Navigator screenLayout: draws the backdrop behind every screen. */
export function withBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      {children}
    </View>
  );
}
