// Hyalotech Android theme. Mirrors shared/design-tokens.json.
// The Expo app is scaffolded in Phase 3; this file is the agreed token set.

export const colors = {
  primary: '#0C1D4E',
  primaryForeground: '#FFFFFF',
  accent: '#1D4ED8',
  accentForeground: '#FFFFFF',
  background: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  foreground: '#0F172A',
  muted: '#F1F5F9',
  mutedForeground: '#64748B',
  success: '#16A34A',
  warning: '#D97706',
  destructive: '#DC2626',
  info: '#0EA5E9',
} as const;

export const chartSeries = ['#1D4ED8', '#0C1D4E', '#16A34A', '#D97706', '#0EA5E9', '#DC2626'] as const;

export const radius = 8;
export const minTouchTarget = 48;

export const typography = {
  fontFamily: 'Inter',
  // No thin weights: text must stay readable in bright sun.
  weights: { regular: '400', medium: '500', semibold: '600', bold: '700' },
  sizes: { caption: 13, body: 16, title: 20, heading: 24 },
} as const;

export type ThemeColors = typeof colors;
