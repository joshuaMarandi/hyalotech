"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog, where "Save as PDF" makes the PDF. */
export function PrintButton() {
  const t = useTranslations("reports");
  return (
    <Button onClick={() => window.print()}>
      <Printer aria-hidden />
      {t("printPdf")}
    </Button>
  );
}
