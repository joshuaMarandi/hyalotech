"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, ListFilter, Search, X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { tableFeatures, useTable, type ColumnDef, type RowData } from "@tanstack/react-table";
import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSession } from "@/components/providers/session-provider";
import { cn } from "@/lib/utils";
import { PAGE_SIZES, type ListState } from "@/lib/list";
import type { ListResult } from "./use-list";
import { FilterRegistry, FilterSelect, type FilterChip } from "./filter-select";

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
  /** Extra filter controls shown next to the search box (older lists) */
  filters?: React.ReactNode;
  /** Filters offered in the Filter popover, one select each, shown as removable chips when set */
  filterDefs?: FilterDef[];
  /** One filter shown as status pills next to the search box */
  pills?: FilterDef;
  /** Called with a filter key and value (undefined clears it) */
  onFilterChange?: (key: string, value: string | undefined) => void;
  onClearFilters?: () => void;
  /** Key for remembering hidden columns per user; no Columns menu without it */
  tableId?: string;
  /** Column ids kept on phones; the rest show from the md breakpoint */
  phoneColumns?: string[];
  /** Buttons at the right of the toolbar (Export) */
  toolbar?: React.ReactNode;
  getRowId: (row: Row) => string;
  onRowClick?: (row: Row) => void;
  empty: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode };
};

export type FilterDef = { key: string; label: string; options: { value: string; label: string }[] };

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
  filterDefs = [],
  pills,
  onFilterChange,
  onClearFilters,
  tableId,
  phoneColumns,
  toolbar,
  getRowId,
  onRowClick,
  empty,
}: Props<Row>) {
  const t = useTranslations("table");
  const { userId } = useSession();
  const storageKey = tableId ? `hyalo.columns.${userId}.${tableId}` : null;
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from browser storage after mount
      if (Array.isArray(saved)) setHidden(saved.filter((x): x is string => typeof x === "string"));
    } catch {
      // Storage unavailable: all columns stay visible.
    }
  }, [storageKey]);
  const toggleColumn = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    if (storageKey) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Not remembered this time.
      }
    }
  };
  // Chips come from every filter control inside the popover (see FilterRegistry).
  const [chipMap, setChipMap] = useState<Record<string, FilterChip>>({});
  const setChip = useCallback((id: string, chip: FilterChip | null) => {
    setChipMap((m) => {
      if (!chip) {
        if (!(id in m)) return m;
        const next = { ...m };
        delete next[id];
        return next;
      }
      const old = m[id];
      if (old && old.label === chip.label && old.value === chip.value) return { ...m, [id]: { ...old, clear: chip.clear } };
      return { ...m, [id]: chip };
    });
  }, []);
  const registry = useMemo(() => ({ set: setChip }), [setChip]);
  const chips = Object.entries(chipMap);
  const hasFilterPanel = filterDefs.length > 0 || Boolean(filters);
  const shown = (id: string) => !hidden.includes(id);
  const phoneClass = (id: string) => (phoneColumns && id !== "actions" && !phoneColumns.includes(id) ? "hidden md:table-cell" : undefined);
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
    <FilterRegistry.Provider value={registry}>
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
        {pills ? (
          <div role="group" aria-label={pills.label} className="flex flex-wrap items-center gap-1">
            {[{ value: "", label: t("all") }, ...pills.options].map((o) => {
              const on = (state.filters[pills.key] ?? "") === o.value;
              return (
                <Button key={o.value || "all"} type="button" size="sm" variant={on ? "secondary" : "ghost"} aria-pressed={on} className="h-8 rounded-full px-3" onClick={() => onFilterChange?.(pills.key, o.value || undefined)}>
                  {o.label}
                </Button>
              );
            })}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {hasFilterPanel ? (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8">
                  <ListFilter aria-hidden />
                  {t("filter")}
                  {chips.length > 0 ? <Badge className="h-5 min-w-5 rounded-full px-1.5 tabular-nums">{chips.length}</Badge> : null}
                </Button>
              </PopoverTrigger>
              {/* Always mounted, so every set filter can show its chip while the panel is closed. */}
              <PopoverContent forceMount align="end" className="w-[min(92vw,30rem)] data-[state=closed]:hidden">
                <div className="grid gap-3 sm:grid-cols-2">
                  {filterDefs.map((f) => (
                    <div key={f.key} className="space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">{f.label}</span>
                      <FilterSelect label={f.label} value={state.filters[f.key]} onChange={(v) => onFilterChange?.(f.key, v)} options={f.options} className="w-full" />
                    </div>
                  ))}
                  {filters ? <div className="col-span-full grid gap-2 sm:grid-cols-2 [&>*]:w-full">{filters}</div> : null}
                </div>
              </PopoverContent>
            </Popover>
          ) : null}
          {tableId ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8">
                  <Columns3 aria-hidden />
                  <span className="hidden sm:inline">{t("columns")}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs text-muted-foreground">{t("columns")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {table.getAllLeafColumns().filter((c) => c.id !== "actions" && typeof c.columnDef.header === "string").map((c) => (
                  <DropdownMenuCheckboxItem key={c.id} checked={shown(c.id)} onCheckedChange={() => toggleColumn(c.id)} onSelect={(e) => e.preventDefault()}>
                    {c.columnDef.header as string}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {toolbar}
        </div>
      </div>
      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
          {chips.map(([id, c]) => (
            <Badge key={id} variant="secondary" className="gap-1 pr-1">
              {c.label}: {c.value}
              <button type="button" className="rounded-sm p-0.5 hover:bg-background/60" aria-label={t("removeFilter", { name: c.label })} onClick={c.clear}>
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
          <Button variant="link" size="sm" className="h-auto px-1 text-xs" onClick={() => (onClearFilters ? onClearFilters() : chips.forEach(([, c]) => c.clear()))}>
            {t("clearFilters")}
          </Button>
        </div>
      ) : null}
      {!loadingFirst && query.isError ? (
        <div className="p-3">
          <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-danger-bg p-3 text-sm text-danger">
            {t("loadError")}
            {query.error instanceof Error ? `: ${query.error.message}` : ""}
            <Button variant="link" size="sm" className="h-auto p-0 text-danger underline" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          </p>
        </div>
      ) : null}

      <div className={cn("relative max-h-[calc(100svh-15rem)] min-h-40 overflow-auto", query.isFetching && !loadingFirst && "opacity-70 transition-opacity")}>
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.filter((h) => shown(h.column.id)).map((header) => {
                  const id = header.column.id;
                  const canSort = sortable.includes(id);
                  const dir = state.sort?.id === id ? (state.sort.desc ? "desc" : "asc") : null;
                  return (
                    <TableHead
                      key={header.id}
                      className={cn("h-10 font-semibold text-figure", phoneClass(id))}
                      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <Button variant="ghost" size="sm" className="-ml-2 h-8 px-2 font-semibold text-figure" onClick={() => toggleSort(id)}>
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
                    {columns.slice(0, Math.max(1, columns.length - hidden.length)).map((_, j) => (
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
                    {row.getAllCells().filter((cell) => shown(cell.column.id)).map((cell) => (
                      <TableCell key={cell.id} className={phoneClass(cell.column.id)}>
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>

        {!loadingFirst && !query.isError && rows.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3 px-4 py-6">
            <p className="text-sm text-muted-foreground">{empty.title}</p>
            {empty.action}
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
    </FilterRegistry.Provider>
  );
}
