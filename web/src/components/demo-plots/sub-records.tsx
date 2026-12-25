"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RecordFormDialog, type FieldSpec, type FormValues } from "@/components/shared/crud/record-form-dialog";
import { specSchema } from "@/lib/demo-plots/options";
import { createClient } from "@/lib/supabase/client";

export type Row = Record<string, unknown> & { id: string };
export type SubColumn = { key: string; label: string; render?: (row: Row) => React.ReactNode; numeric?: boolean };

/**
 * One section of a demo plot (a log, the blocks, visits...): a table with
 * add, edit and delete through a dialog. The database refuses records the
 * workflow does not allow and the message is shown in the dialog.
 */
export function SubRecords({
  plotId,
  table,
  listTable,
  title,
  description,
  columns,
  fields,
  bounds,
  toValues,
  toRow,
  match,
  order = "created_at",
  canAdd,
  canChange,
  prepare,
  extra,
  empty,
  noDelete,
}: {
  plotId: string;
  table: string;
  /** View used for reading, when it adds calculated columns. */
  listTable?: string;
  title: string;
  description?: string;
  columns: SubColumn[];
  fields: FieldSpec[];
  bounds?: Record<string, [number, number]>;
  toValues: (row: Row | null) => FormValues;
  toRow: (values: FormValues, row: Row | null) => Record<string, unknown>;
  /** Extra equality filters, e.g. the kind of log. */
  match?: Record<string, string>;
  order?: string;
  canAdd: boolean;
  canChange: boolean;
  /** Runs before the add dialog opens and can fill defaults, e.g. the current GPS position. */
  prepare?: () => Promise<Partial<FormValues>>;
  /** Rendered under each row's cells, e.g. photo links. */
  extra?: (row: Row) => React.ReactNode;
  empty?: string;
  /** Rows can be changed but not removed (e.g. blocks shown again under planting). */
  noDelete?: boolean;
}) {
  const t = useTranslations("common");
  const td = useTranslations("demo.sub");
  const queryClient = useQueryClient();
  const db = () => createClient() as unknown as SupabaseClient;
  const [dialog, setDialog] = useState<{ open: boolean; row: Row | null; defaults: FormValues }>({ open: false, row: null, defaults: {} });
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const key = ["demo-sub", table, plotId, match ?? {}];

  const rows = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = db().from(listTable ?? table).select("*").eq("plot_id", plotId);
      for (const [k, v] of Object.entries(match ?? {})) q = q.eq(k, v);
      const { data, error } = await q.order(order, { ascending: true }).limit(500);
      if (error) throw error;
      return data as Row[];
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
    void queryClient.invalidateQueries({ queryKey: ["demo-plot", plotId] });
  };

  const open = async (row: Row | null) => {
    let defaults = toValues(row);
    if (!row && prepare) {
      setPreparing(true);
      defaults = { ...defaults, ...(await prepare()) } as FormValues;
      setPreparing(false);
    }
    setDialog({ open: true, row, defaults });
  };

  const save = async (values: FormValues) => {
    const payload = toRow(values, dialog.row);
    const res = dialog.row
      ? await db().from(table).update(payload).eq("id", dialog.row.id)
      : await db().from(table).insert({ plot_id: plotId, ...(match ?? {}), ...payload });
    if (res.error) return res.error.message;
    toast.success(dialog.row ? t("saved") : td("added"));
    refresh();
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    const { error } = await db().from(table).delete().eq("id", toDelete.id);
    setDeleting(false);
    if (error) return void toast.error(error.message);
    setToDelete(null);
    toast.success(td("deleted"));
    refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {canAdd ? (
          <CardAction>
            <Button size="sm" variant="outline" disabled={preparing} onClick={() => void open(null)}>
              <Plus aria-hidden />
              {t("add")}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : rows.isError ? (
          <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{rows.error.message}</p>
        ) : !rows.data.length ? (
          <p className="text-sm text-muted-foreground">{empty ?? td("empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c.key} className={c.numeric ? "text-right" : undefined}>
                    {c.label}
                  </TableHead>
                ))}
                {canChange ? (
                  <TableHead className="w-20">
                    <span className="sr-only">{t("actions")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.data.map((r) => (
                <TableRow key={r.id}>
                  {columns.map((c) => (
                    <TableCell key={c.key} className={c.numeric ? "text-right tabular-nums" : "align-top"}>
                      {c.render ? c.render(r) : r[c.key] === null || r[c.key] === undefined || r[c.key] === "" ? "-" : String(r[c.key])}
                      {c === columns[0] && extra ? extra(r) : null}
                    </TableCell>
                  ))}
                  {canChange ? (
                    <TableCell className="whitespace-nowrap">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("edit")} onClick={() => void open(r)}>
                        <Pencil aria-hidden />
                      </Button>
                      {noDelete ? null : (
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("delete")} onClick={() => setToDelete(r)}>
                          <Trash2 aria-hidden />
                        </Button>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <RecordFormDialog
        open={dialog.open}
        onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
        title={title}
        fields={fields}
        schema={specSchema(fields, bounds)}
        defaults={dialog.defaults}
        editing={Boolean(dialog.row)}
        wide={fields.length > 6}
        onSave={save}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={td("deleteTitle")}
        description={td("deleteText")}
        confirmLabel={t("delete")}
        destructive
        pending={deleting}
        onConfirm={() => void remove()}
      />
    </Card>
  );
}
