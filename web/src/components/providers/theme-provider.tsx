"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { THEME_COOKIE, type ThemeMode } from "@/lib/theme";

const ThemeContext = createContext<{ theme: ThemeMode; setTheme: (t: ThemeMode) => void }>({ theme: "dark", setTheme: () => {} });

export function ThemeProvider({ initial, children }: { initial: ThemeMode; children: React.ReactNode }) {
  const [theme, setState] = useState<ThemeMode>(initial);
  const setTheme = useCallback((next: ThemeMode) => {
    setState(next);
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(next);
    root.style.colorScheme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
