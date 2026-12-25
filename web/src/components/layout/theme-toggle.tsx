"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/providers/theme-provider";

export function ThemeToggle() {
  const t = useTranslations("topbar");
  const { theme, setTheme } = useTheme();
  const label = theme === "dark" ? t("lightMode") : t("darkMode");
  return (
    <Button variant="ghost" size="icon" className="hidden sm:inline-flex" aria-label={label} title={label} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
      {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}
