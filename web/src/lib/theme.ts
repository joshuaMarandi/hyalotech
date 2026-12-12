/** Colour mode for the signed-in app. Dark glass is the default (D-051). */
export type ThemeMode = "dark" | "light";
export const THEME_COOKIE = "hyalo-theme";
export const parseTheme = (value: string | undefined): ThemeMode => (value === "light" ? "light" : "dark");
