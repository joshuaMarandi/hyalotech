import Image from "next/image";
import { getTranslations } from "next-intl/server";

/**
 * Company letterhead and footer for printed records and lists (A4). The
 * address and website come from the soil report template supplied by the client.
 */
export async function Letterhead({ title, meta }: { title: React.ReactNode; meta?: React.ReactNode }) {
  const t = await getTranslations("common");
  return (
    <header className="mb-4 border-b-2 border-primary pb-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Image src="/brand/logo-512.png" alt="" width={56} height={56} className="size-14" />
          <div className="leading-tight">
            <p className="text-base font-semibold text-primary">{t("company")}</p>
            <p className="text-xs text-muted-foreground">{t("companyAddress")}</p>
            <p className="text-xs text-muted-foreground">www.hyalotech.hyalosustainers.com</p>
          </div>
        </div>
        {meta ? <div className="text-right text-xs text-muted-foreground">{meta}</div> : null}
      </div>
      <h1 className="mt-3 text-center text-lg font-semibold">{title}</h1>
    </header>
  );
}

/** Footer repeated at the bottom of every printed page. */
export async function PrintFooter() {
  const t = await getTranslations("common");
  return (
    <footer className="mt-8 border-t pt-2 text-center text-[10px] text-muted-foreground print:fixed print:inset-x-0 print:bottom-0 print:bg-white">
      {t("company")} | {t("companyAddress")} | www.hyalotech.hyalosustainers.com
    </footer>
  );
}
