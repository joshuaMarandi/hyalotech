"use client";

import { Archive, Eye, MoreHorizontal, Pencil, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Standard row menu: View, Edit, Archive / Restore. Only given handlers are shown. */
export function RowActions({
  onView,
  onEdit,
  onArchive,
  onRestore,
  children,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onArchive?: () => void;
  onRestore?: () => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t("actions")}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {onView ? (
            <DropdownMenuItem onSelect={onView}>
              <Eye aria-hidden />
              {t("view")}
            </DropdownMenuItem>
          ) : null}
          {onEdit ? (
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden />
              {t("edit")}
            </DropdownMenuItem>
          ) : null}
          {children}
          {onArchive || onRestore ? <DropdownMenuSeparator /> : null}
          {onArchive ? (
            <DropdownMenuItem variant="destructive" onSelect={onArchive}>
              <Archive aria-hidden />
              {t("archive")}
            </DropdownMenuItem>
          ) : null}
          {onRestore ? (
            <DropdownMenuItem onSelect={onRestore}>
              <RotateCcw aria-hidden />
              {t("restore")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
