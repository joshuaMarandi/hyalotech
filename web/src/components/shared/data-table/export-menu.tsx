"use client";

import { useState } from "react";
import { BookmarkPlus, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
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
import { SaveReportDialog } from "@/components/reports/save-report-dialog";
import { useRangeFilters } from "./use-list";

/** Downloads the current filtered list from /api/v1/export (RLS applies there too). */
export function ExportMenu({ dataset, module, state: listState }: { dataset: string; module: string; state: ListState }) {
  const t = useTranslations("table");
  // The page date filter travels with the export; lists without a date column ignore it.
  const range = useRangeFilters("all");
  const state = { ...listState, filters: { ...listState.filters, ...range } };
  const allowed = useCan(module, "export");
  const canSave = useCan("reports", "create");
  const [saving, setSaving] = useState(false);
  if (!allowed) return null;

  const href = (format: "csv" | "xlsx") => {
    const params = listStateToParams(state);
    params.set("format", format);
    return `/api/v1/export/${dataset}?${params.toString()}`;
  };

  return (
    <>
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
        <DropdownMenuItem asChild>
          <a href={`/print/report/${dataset}?${listStateToParams(state).toString()}`} target="_blank" rel="noopener">
            <Printer aria-hidden />
            {t("exportPdf")}
          </a>
        </DropdownMenuItem>
        {canSave ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setSaving(true)}>
              <BookmarkPlus aria-hidden />
              {t("saveAsReport")}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
    {canSave ? <SaveReportDialog open={saving} onOpenChange={setSaving} dataset={dataset} state={state} /> : null}
    </>
  );
}
