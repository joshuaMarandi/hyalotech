// Hyalotech Android theme. Mirrors shared/design-tokens.json.
// Glass style (D-051): translucent cards over a deep navy page with faint
// brand glows. Dark is the default; the light version is chosen in More.
// The choice is read once at start-up, so changing it restarts the app.
import { reloadAppAsync } from "expo";
import Storage from "expo-sqlite/kv-store";

export type ThemeMode = "dark" | "light";

const light = {
  primary: "#0C1D4E",
  primaryForeground: "#FFFFFF",
  accent: "#1D4ED8",
  accentForeground: "#FFFFFF",
  background: "#EEF3FB",
  card: "#FFFFFF",
  border: "#DDE4F0",
  foreground: "#0F172A",
  muted: "#E8EEF8",
  mutedForeground: "#5B6B86",
  success: "#16A34A",
  warning: "#D97706",
  destructive: "#DC2626",
  info: "#0EA5E9",
  // Glass and chrome
  header: "#0C1D4E",
  tabBar: "#FFFFFF",
  glass: "rgba(255,255,255,0.78)",
  glassBorder: "rgba(255,255,255,0.95)",
  glow1: "#3B82F6",
  glow2: "#6366F1",
  glowOpacity: "0.18",
  overlay: "rgba(15,23,42,0.5)",
};

type Palette = { [K in keyof typeof light]: string };

const dark: Palette = {
  primary: "#2563EB",
  primaryForeground: "#FFFFFF",
  accent: "#60A5FA",
  accentForeground: "#04102A",
  background: "#050A18",
  card: "#0E1733",
  border: "rgba(255,255,255,0.10)",
  foreground: "#E7ECF7",
  muted: "rgba(255,255,255,0.07)",
  mutedForeground: "#94A3C4",
  success: "#22C55E",
  warning: "#F59E0B",
  destructive: "#EF4444",
  info: "#38BDF8",
  header: "#070D20",
  tabBar: "#070D20",
  glass: "rgba(255,255,255,0.06)",
  glassBorder: "rgba(255,255,255,0.11)",
  glow1: "#2563EB",
  glow2: "#4F46E5",
  glowOpacity: "0.32",
  overlay: "rgba(2,6,18,0.7)",
};

function readMode(): ThemeMode {
  try {
    // Synchronous so every screen's styles see the right colours from the start.
    return Storage.getItemSync("theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export const themeMode: ThemeMode = readMode();
export const colors: Palette = themeMode === "dark" ? dark : light;

/** Saves the colour mode and restarts the app so every screen picks it up. */
export async function setThemeMode(mode: ThemeMode) {
  Storage.setItemSync("theme", mode);
  await reloadAppAsync("theme");
}

export const chartSeries =
  themeMode === "dark"
    ? (["#3B82F6", "#A5B4FC", "#22C55E", "#F59E0B", "#38BDF8", "#EF4444"] as const)
    : (["#1D4ED8", "#6366F1", "#16A34A", "#D97706", "#0EA5E9", "#DC2626"] as const);

export const radius = 12;
export const minTouchTarget = 48;

export const typography = {
  fontFamily: "Inter",
  // No thin weights: text must stay readable in bright sun.
  weights: { regular: "400", medium: "500", semibold: "600", bold: "700" },
  sizes: { caption: 13, body: 16, title: 20, heading: 24 },
} as const;

export type ThemeColors = Palette;
