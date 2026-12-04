"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCan } from "@/components/providers/session-provider";
import { listStateToParams, type ListState } from "@/lib/list";

/** Downloads the current filtered list from /api/v1/export (RLS applies there too). */
export function ExportMenu({ dataset, module, state }: { dataset: string; module: string; state: ListState }) {
  const t = useTranslations("table");
  const allowed = useCan(module, "export");
  if (!allowed) return null;

  const href = (format: "csv" | "xlsx") => {
    const params = listStateToParams(state);
    params.set("format", format);
    return `/api/v1/export/${dataset}?${params.toString()}`;
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Download aria-hidden />
          {t("export")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{t("exportFiltered")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href={href("xlsx")} download>
            <FileSpreadsheet aria-hidden />
            {t("exportExcel")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href("csv")} download>
            <FileText aria-hidden />
            {t("exportCsv")}
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
