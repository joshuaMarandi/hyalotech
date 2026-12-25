"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import type { FarmerOption } from "@/components/forms/farmer-picker";
import type { DatasetDef, ListState } from "@/lib/list";
import { createClient } from "@/lib/supabase/client";
import { RecordFormDialog, type FieldSpec, type FormValues, type Option } from "./record-form-dialog";

/** Loose translator for keys built from a prefix at runtime. */
export type Translate = (key: string, values?: Record<string, string | number | Date>) => string;

export type CrudFilter = { key: string; label: string; options: Option[] };

export type CrudForm<Row> = {
  fields: FieldSpec[];
  schema: z.ZodType<FormValues>;
  toValues: (row: Row | null) => FormValues;
  toRow: (values: FormValues, row: Row | null) => Record<string, unknown>;
  initialFarmer?: (row: Row) => FarmerOption | null;
  wide?: boolean;
};

/**
 * A standard module list: header with Export and Add, search, filters,
 * sorting, pagination, a create/edit dialog and archive with confirmation.
 * Texts come from `<prefix>.*` keys (add, addTitle, editTitle, formDescription,
 * searchPlaceholder, emptyTitle, emptyDescription, created, updated, archived,
 * archiveTitle, archiveText, count, description).
 */
export function CrudPage<Row extends { id: string | null; deleted_at?: string | null }>({
  title,
  prefix,
  icon,
  module,
  table,
  dataset,
  datasetKey,
  columns,
  sortable,
  filters = [],
  form,
  customForm,
  summary,
  onArchive,
  canCreateOverride,
  rowActions,
  onRowClick,
  above,
  initial,
  noArchive,
  mode = "list",
  newRoute,
  phoneColumns,
  embedded = false,
  fixedFilters,
}: {
  title: string;
  prefix: string;
  icon: LucideIcon;
  module: string;
  /** Table written to on save and archive. */
  table: string;
  dataset: DatasetDef<Row>;
  datasetKey: string;
  columns: DataTableColumn<Row>[];
  sortable: string[];
  filters?: CrudFilter[];
  form?: CrudForm<Row>;
  /** A module with its own create and edit dialog instead of `form`. */
  customForm?: { onAdd: () => void; onEdit: (row: Row) => void };
  /** Summary cards above the table, following the list's filters. */
  summary?: (state: ListState) => React.ReactNode;
  /** Replaces the plain archive update, e.g. with a database function. Returns an error message. */
  onArchive?: (row: Row) => Promise<string | void>;
  canCreateOverride?: boolean;
  rowActions?: (row: Row) => React.ReactNode;
  onRowClick?: (row: Row) => void;
  above?: React.ReactNode;
  initial?: { filters?: Record<string, string | undefined> };
  /** Rows of this list cannot be archived. */
  noArchive?: boolean;
  /**
   * "list" (default) shows the list. "dialog" shows only the new-record form
   * over the page (the @modal route), "page" shows it as a page (a direct
   * visit to .../new).
   */
  mode?: "list" | "dialog" | "page";
  /** The module has a .../new route; Add goes there instead of opening the dialog in place. */
  newRoute?: boolean;
  /** Column ids kept on phones */
  phoneColumns?: string[];
  /** Inside a record page: no page title, date filter or "new" route. */
  embedded?: boolean;
  /** Filters always applied and not shown, such as the record a list belongs to. */
  fixedFilters?: Record<string, string>;
}) {
  // Keys are built from the module prefix at runtime.
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const canCreate = useCan(module, "create") && (canCreateOverride ?? true);
  const canEdit = useCan(module, "edit");
  const canDelete = useCan(module, "delete") && !noArchive;
  const { state, update, setFilter, reset } = useListState(dataset as never, initial);
  const effective = fixedFilters ? { ...state, filters: { ...state.filters, ...fixedFilters } } : state;
  const query = useList(dataset, effective);
  const router = useRouter();
  const pathname = usePathname();
  const listPath = pathname.replace(/\/new$/, "");
  const [dialog, setDialog] = useState<{ open: boolean; row: Row | null }>({ open: false, row: null });
  const [archive, setArchive] = useState<Row | null>(null);
  const [archiving, setArchiving] = useState(false);
  // Tables are chosen per module at runtime.
  const db = () => createClient() as unknown as SupabaseClient;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["list"] });

  const save = async (values: FormValues): Promise<string | void> => {
    if (!form) return;
    const row = form.toRow(values, dialog.row);
    const res = dialog.row?.id ? await db().from(table).update(row).eq("id", dialog.row.id) : await db().from(table).insert(row);
    if (res.error) return res.error.message;
    toast.success(t(`${prefix}.${dialog.row ? "updated" : "created"}`));
    await refresh();
  };

  if (mode !== "list" && form) {
    const close = () => (mode === "dialog" ? router.back() : router.push(listPath));
    const formProps = {
      title: t(`${prefix}.addTitle`),
      description: t(`${prefix}.formDescription`),
      fields: form.fields,
      schema: form.schema,
      defaults: form.toValues(null),
      editing: false,
      onSave: save,
      wide: true,
      draftKey: `${module}.new`,
    };
    if (mode === "page") {
      return (
        <>
          <PageHeader title={t(`${prefix}.addTitle`)} description={t(`${prefix}.formDescription`)} />
          <RecordFormDialog {...formProps} open inline onOpenChange={(o) => !o && close()} />
        </>
      );
    }
    return <RecordFormDialog {...formProps} open onOpenChange={(o) => !o && close()} />;
  }

  const doArchive = async () => {
    if (!archive?.id) return;
    setArchiving(true);
    const message = onArchive
      ? await onArchive(archive)
      : (await db().from(table).update({ deleted_at: new Date().toISOString() }).eq("id", archive.id)).error?.message;
    setArchiving(false);
    if (message) return void toast.error(message);
    toast.success(t(`${prefix}.archived`));
    setArchive(null);
    await refresh();
  };

  const allColumns: DataTableColumn<Row>[] = [
    ...columns,
    {
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: ({ row }: { row: { original: Row } }) => {
        const r = row.original;
        const extra = rowActions?.(r);
        if (!((form || customForm) && canEdit) && !canDelete && !extra && !onRowClick) return null;
        return (
          <RowActions
            onView={onRowClick ? () => onRowClick(r) : undefined}
            onEdit={(form || customForm) && canEdit && !r.deleted_at ? () => (customForm ? customForm.onEdit(r) : setDialog({ open: true, row: r })) : undefined}
            onArchive={canDelete && !r.deleted_at ? () => setArchive(r) : undefined}
          >
            {extra}
          </RowActions>
        );
      },
    } as DataTableColumn<Row>,
  ];

  const filtered = Boolean(state.q) || Object.values(state.filters).some(Boolean);
  const Icon = icon;
  const addButton = newRoute && !embedded ? (
    <Button asChild>
      <Link href={`${listPath}/new`}>
        <Plus aria-hidden />
        {t(`${prefix}.add`)}
      </Link>
    </Button>
  ) : (
    <Button onClick={() => (customForm ? customForm.onAdd() : setDialog({ open: true, row: null }))}>
      <Plus aria-hidden />
      {t(`${prefix}.add`)}
    </Button>
  );

  return (
    <>
      {embedded ? (
        (form || customForm) && canCreate ? <div className="flex justify-end">{addButton}</div> : null
      ) : (
        <>
          <PageHeader title={title} description={t(`${prefix}.description`)} actions={(form || customForm) && canCreate ? addButton : null} />
          {dataset.dateKey ? <DateRangeFilter defaultPeriod={dataset.defaultPeriod} /> : null}
        </>
      )}
      {above}
      {summary ? summary(effective) : null}
      <DataTable
        columns={allColumns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={sortable}
        searchPlaceholder={t(`${prefix}.searchPlaceholder`)}
        getRowId={(r) => r.id ?? ""}
        onRowClick={onRowClick ?? (customForm && canEdit ? customForm.onEdit : form && canEdit ? (r) => setDialog({ open: true, row: r }) : undefined)}
        filterDefs={filters}
        onFilterChange={setFilter}
        onClearFilters={reset}
        tableId={datasetKey}
        phoneColumns={phoneColumns}
        toolbar={<ExportMenu dataset={datasetKey} module={module} state={effective} />}
        empty={{
          icon: Icon,
          title: filtered ? t("table.noMatches") : t(`${prefix}.emptyTitle`),
          description: filtered ? t("table.noMatchesHint") : t(`${prefix}.emptyDescription`),
          action: !filtered && (form || customForm) && canCreate ? addButton : undefined,
        }}
      />
      {form ? (
        <RecordFormDialog
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          title={t(`${prefix}.${dialog.row ? "editTitle" : "addTitle"}`)}
          description={t(`${prefix}.formDescription`)}
          fields={form.fields}
          schema={form.schema}
          defaults={form.toValues(dialog.row)}
          editing={Boolean(dialog.row)}
          initialFarmer={dialog.row && form.initialFarmer ? form.initialFarmer(dialog.row) : null}
          onSave={save}
          wide={form.wide ?? true}
          draftKey={`${module}.new`}
        />
      ) : null}
      <ConfirmDialog
        open={archive !== null}
        onOpenChange={(o) => !o && setArchive(null)}
        title={t(`${prefix}.archiveTitle`)}
        description={t(`${prefix}.archiveText`)}
        confirmLabel={t("common.archive")}
        destructive
        pending={archiving}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}
