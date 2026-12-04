import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Storage from "expo-sqlite/kv-store";
import en from "./en.json";
import sw from "./sw.json";

export type Locale = "en" | "sw";
type Messages = typeof en;

const catalogs: Record<Locale, Messages> = { en, sw };
const LOCALE_KEY = "hyalotech.locale";

// Dot paths of every string in the English file, for typed keys.
type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Paths<Messages>;
/** Keys that have .one and .other children */
type PluralKeys<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends { one: string; other: string } ? `${P}${K}` : T[K] extends string ? never : PluralKeys<T[K], `${P}${K}.`>;
}[keyof T & string];
export type PluralKey = PluralKeys<Messages>;

type Params = Record<string, string | number>;

function lookup(messages: Messages, key: string): string | undefined {
  const value = key.split(".").reduce<unknown>((o, p) => (o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined), messages);
  return typeof value === "string" ? value : undefined;
}

function interpolate(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** Translate outside React (sync engine notices); uses the stored locale. */
export function translate(locale: Locale, key: MessageKey | string, params?: Params): string {
  return interpolate(lookup(catalogs[locale], key) ?? lookup(catalogs.en, key) ?? key, params);
}

type I18n = {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: MessageKey, params?: Params) => string;
  /** Plural form: key.one when count is 1, key.other otherwise; {count} is filled in */
  tp: (key: PluralKey, count: number, params?: Params) => string;
  /** Untyped lookup for keys built at runtime (answer error codes, statuses) */
  tx: (key: string, params?: Params) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => (Storage.getItemSync(LOCALE_KEY) === "sw" ? "sw" : "en"));

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    Storage.setItemSync(LOCALE_KEY, l);
  }, []);

  useEffect(() => {
    // Keep the stored value in step if another screen changed it.
    Storage.setItemSync(LOCALE_KEY, locale);
  }, [locale]);

  const value = useMemo<I18n>(() => {
    const tx = (key: string, params?: Params) => translate(locale, key, params);
    return {
      locale,
      setLocale,
      t: (key, params) => tx(key, params),
      tp: (key, count, params) => tx(`${key}.${count === 1 ? "one" : "other"}`, { count, ...params }),
      tx,
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside I18nProvider");
  return ctx;
}

export function storedLocale(): Locale {
  return Storage.getItemSync(LOCALE_KEY) === "sw" ? "sw" : "en";
}
