"use client";

import { useState } from "react";
import { FlaskConical, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { pesticidesDataset, type PesticideRow } from "@/lib/datasets";
import { PesticideFormDialog, WHO_CLASSES } from "./pesticide-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, PesticideRow>();
const whoTone: Record<string, StatusTone> = { Ia: "danger", Ib: "danger", II: "warning", III: "info", U: "neutral" };

export function PesticidesPage() {
  const t = useTranslations();
  const canCreate = useCan("pesticides", "create");
  const canEdit = useCan("pesticides", "edit");
  const { state, update, setFilter, reset } = useListState(pesticidesDataset as never);
  const query = useList(pesticidesDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; row: PesticideRow | null }>({ open: false, row: null });
  const edit = (row: PesticideRow) => setDialog({ open: true, row });

  const columns: DataTableColumn<PesticideRow>[] = [
    col.accessor("name", {
      header: t("pesticides.fields.name"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.registration_no}</div>
        </div>
      ),
    }),
    col.accessor("active_ingredient", { header: t("pesticides.fields.activeIngredient") }),
    col.accessor("rate", { header: t("pesticides.fields.rate"), cell: (c) => <span className="text-sm">{c.getValue()}</span> }),
    col.accessor("phi_days", {
      header: t("pesticides.fields.phiDays"),
      cell: (c) => <span className="tabular-nums">{c.getValue() ?? ""}</span>,
    }),
    col.accessor("who_class", {
      header: t("pesticides.fields.whoClass"),
      cell: (c) => (c.getValue() ? <StatusBadge tone={whoTone[c.getValue()!]}>{c.getValue()}</StatusBadge> : null),
    }),
    col.accessor((r) => r.pesticide_targets.length, { id: "targets", header: t("pesticides.fields.targets"), cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor("is_active", {
      header: t("pesticides.fields.active"),
      cell: (c) => <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("products.active") : t("products.inactive")}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => (canEdit ? <RowActions onEdit={() => edit(c.row.original)} /> : null),
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.pesticides")}
        description={query.data ? t("pesticides.count", { count: query.data.total }) : t("pesticides.description")}
        actions={
          <>
            <ExportMenu dataset="pesticides" module="pesticides" state={state} />
            {canCreate ? (
              <Button onClick={() => setDialog({ open: true, row: null })}>
                <Plus aria-hidden />
                {t("pesticides.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DataTable
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["name", "active_ingredient", "phi_days", "who_class"]}
        searchPlaceholder={t("pesticides.searchPlaceholder")}
        getRowId={(r) => r.id}
        onRowClick={canEdit ? edit : undefined}
        filters={
          <>
            <FilterSelect
              label={t("pesticides.fields.whoClass")}
              value={state.filters.who}
              onChange={(v) => setFilter("who", v)}
              options={WHO_CLASSES.map((c) => ({ value: c, label: t(`pesticides.who.${c}`) }))}
            />
            <FilterSelect
              label={t("pesticides.fields.active")}
              value={state.filters.active}
              onChange={(v) => setFilter("active", v)}
              options={[
                { value: "yes", label: t("products.active") },
                { value: "no", label: t("products.inactive") },
              ]}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: FlaskConical, title: filtered ? t("table.noMatches") : t("pesticides.emptyTitle"), description: filtered ? t("table.noMatchesHint") : t("pesticides.emptyDescription") }}
      />
      <PesticideFormDialog open={dialog.open} pesticide={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
    </>
  );
}
