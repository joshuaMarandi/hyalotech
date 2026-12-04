"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { tableFeatures, useTable, type ColumnDef, type RowData } from "@tanstack/react-table";
import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { PAGE_SIZES, type ListState } from "@/lib/list";
import type { ListResult } from "./use-list";

export const dataTableFeatures = tableFeatures({});
export type DataTableFeatures = typeof dataTableFeatures;
// Column value types differ per column; the table only needs the row type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- TValue varies per column, as in TanStack's own examples
export type DataTableColumn<Row extends RowData> = ColumnDef<DataTableFeatures, Row, any>;

type Props<Row extends RowData> = {
  columns: DataTableColumn<Row>[];
  query: UseQueryResult<ListResult<Row>>;
  state: ListState;
  onStateChange: (patch: Partial<ListState>) => void;
  /** Column ids that can be sorted (must exist in the dataset's sortable map) */
  sortable?: string[];
  searchPlaceholder?: string;
  /** Filter controls shown next to the search box */
  filters?: React.ReactNode;
  getRowId: (row: Row) => string;
  onRowClick?: (row: Row) => void;
  empty: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode };
};

const emptyRows: never[] = [];

/** The one table pattern used by every list: search, filters, sorting, pagination. */
export function DataTable<Row extends RowData>({
  columns,
  query,
  state,
  onStateChange,
  sortable = [],
  searchPlaceholder,
  filters,
  getRowId,
  onRowClick,
  empty,
}: Props<Row>) {
  const t = useTranslations("table");
  const rows = query.data?.rows ?? (emptyRows as Row[]);
  const total = query.data?.total ?? 0;
  const table = useTable({ features: dataTableFeatures, columns, data: rows, getRowId: (row) => getRowId(row) });

  const pageCount = Math.max(1, Math.ceil(total / state.pageSize));
  const from = total === 0 ? 0 : state.page * state.pageSize + 1;
  const to = Math.min(total, (state.page + 1) * state.pageSize);
  const loadingFirst = query.isPending;

  const toggleSort = (id: string) => {
    const current = state.sort?.id === id ? state.sort : null;
    onStateChange({ sort: { id, desc: current ? !current.desc : false } });
  };

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:items-center">
        <InputGroup className="lg:max-w-xs">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={state.q}
            onChange={(e) => onStateChange({ q: e.target.value })}
            placeholder={searchPlaceholder ?? t("search")}
            aria-label={searchPlaceholder ?? t("search")}
          />
        </InputGroup>
        {filters ? <div className="flex flex-wrap items-center gap-2">{filters}</div> : null}
      </div>

      <div className={cn("relative", query.isFetching && !loadingFirst && "opacity-70 transition-opacity")}>
        <Table>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const id = header.column.id;
                  const canSort = sortable.includes(id);
                  const dir = state.sort?.id === id ? (state.sort.desc ? "desc" : "asc") : null;
                  return (
                    <TableHead
                      key={header.id}
                      className="h-10 font-semibold text-primary"
                      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <Button variant="ghost" size="sm" className="-ml-2 h-8 px-2 font-semibold text-primary" onClick={() => toggleSort(id)}>
                          <table.FlexRender header={header} />
                          {dir === "asc" ? <ArrowUp aria-hidden /> : dir === "desc" ? <ArrowDown aria-hidden /> : <ArrowUpDown aria-hidden className="opacity-50" />}
                        </Button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loadingFirst
              ? Array.from({ length: Math.min(state.pageSize, 8) }, (_, i) => (
                  <TableRow key={`s-${i}`}>
                    {columns.map((_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full max-w-36" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={onRowClick ? "cursor-pointer" : undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  >
                    {row.getAllCells().map((cell) => (
                      <TableCell key={cell.id}>
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>

        {!loadingFirst && query.isError ? (
          <div className="p-6">
            <EmptyState
              icon={empty.icon}
              title={t("loadError")}
              description={query.error instanceof Error ? query.error.message : undefined}
              action={
                <Button variant="outline" onClick={() => void query.refetch()}>
                  {t("retry")}
                </Button>
              }
              className="border-0"
            />
          </div>
        ) : null}
        {!loadingFirst && !query.isError && rows.length === 0 ? (
          <div className="p-6">
            <EmptyState {...empty} className="border-0" />
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t px-3 py-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span>{t("rowsPerPage")}</span>
          <Select value={String(state.pageSize)} onValueChange={(v) => onStateChange({ pageSize: Number(v) })}>
            <SelectTrigger size="sm" className="w-20" aria-label={t("rowsPerPage")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <span aria-live="polite">{t("range", { from, to, total })}</span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("previous")}
              disabled={state.page === 0}
              onClick={() => onStateChange({ page: state.page - 1 })}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="min-w-16 text-center">{t("page", { page: state.page + 1, pages: pageCount })}</span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("next")}
              disabled={state.page + 1 >= pageCount}
              onClick={() => onStateChange({ page: state.page + 1 })}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
