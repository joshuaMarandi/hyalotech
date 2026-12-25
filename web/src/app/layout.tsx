import type { Metadata } from "next";
import { DM_Sans, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { Providers } from "./providers";
import "./globals.css";

const sans = DM_Sans({ variable: "--font-sans", subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Hyalotech", template: "%s | Hyalotech" },
  description: "Digital agriculture and farm intelligence platform",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} className={`${sans.variable} ${mono.variable} ${theme} h-full antialiased`} style={{ colorScheme: theme }}>
      <body className="min-h-full">
        <NextIntlClientProvider>
          <Providers theme={theme}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
