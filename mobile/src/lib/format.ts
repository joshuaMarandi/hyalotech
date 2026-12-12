import type { Locale } from "@/i18n";

const MONTHS: Record<Locale, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  sw: ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ago", "Sep", "Okt", "Nov", "Des"],
};
const pad = (n: number) => String(n).padStart(2, "0");

/** 14 Dec 2026 (date-only strings are not shifted by time zone) */
export function formatDate(value: string | null | undefined, locale: Locale): string {
  if (!value) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getDate()} ${MONTHS[locale][d.getMonth()]} ${d.getFullYear()}`;
}

/** 14 Dec 2026, 09:05 */
export function formatDateTime(value: string | null | undefined, locale: Locale): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${formatDate(value, locale)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function formatHa(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return `${n.toFixed(n < 10 ? 2 : 1)} ha`;
}

/** TZS 1,250,000 (no decimals; Hermes may lack full Intl, so grouping is done here) */
export function formatTzs(n: number | null | undefined, _locale?: Locale): string {
  if (n == null || !Number.isFinite(n)) return "";
  const whole = Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `TZS ${whole}`;
}
