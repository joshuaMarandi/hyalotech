"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { officersDataset, type OfficerListRow } from "@/lib/datasets";
import { OfficerAssignmentsSheet } from "./officer-assignments-sheet";
import { OfficerFormDialog } from "./officer-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, OfficerListRow>();

export function OfficersPage() {
  const t = useTranslations();
  const canEdit = useCan("field_officers", "edit");
  const { state, update, setFilter, reset } = useListState(officersDataset as never);
  const query = useList(officersDataset, state);
  const regions = useRegions();
  const [editing, setEditing] = useState<OfficerListRow | null>(null);
  const [assignments, setAssignments] = useState<OfficerListRow | null>(null);

  const columns: DataTableColumn<OfficerListRow>[] = [
    col.accessor("full_name", {
      header: t("users.fields.fullName"),
      cell: (c) => (
        <div className="min-w-44">
          <div className="font-medium">{c.getValue() || "-"}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.email}</div>
        </div>
      ),
    }),
    col.accessor("employee_no", { header: t("officers.fields.employeeNo"), cell: (c) => <span className="font-mono text-xs">{c.getValue() ?? "-"}</span> }),
    col.accessor("phone", { header: t("users.fields.phone"), cell: (c) => c.getValue() ?? "-" }),
    col.accessor("region_name", {
      header: t("officers.fields.area"),
      cell: (c) => [c.row.original.district_name, c.getValue()].filter(Boolean).join(", ") || <span className="text-muted-foreground">-</span>,
    }),
    col.accessor("farmer_count", { header: t("officers.fields.farmers"), cell: (c) => <span className="tabular-nums">{c.getValue() ?? 0}</span> }),
    col.accessor("is_active", {
      header: t("users.fields.status"),
      cell: (c) => <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => (
        <RowActions onEdit={canEdit ? () => setEditing(c.row.original) : undefined}>
          <DropdownMenuItem onSelect={() => setAssignments(c.row.original)}>
            <Users aria-hidden />
            {t("officers.manageFarmers")}
          </DropdownMenuItem>
        </RowActions>
      ),
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.fieldOfficers")}
        description={t("officers.description")}
      />
      <DataTable
        tableId="field-officers"
        toolbar={<ExportMenu dataset="field-officers" module="field_officers" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["full_name", "employee_no", "region_name", "farmer_count"]}
        searchPlaceholder={t("officers.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={(r) => setAssignments(r)}
        filters={
          <>
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            <FilterSelect
              label={t("users.fields.status")}
              value={state.filters.active}
              onChange={(v) => setFilter("active", v)}
              options={[
                { value: "yes", label: t("users.status.active") },
                { value: "no", label: t("users.status.inactive") },
              ]}
              className="w-36"
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: Users,
          title: filtered ? t("table.noMatches") : t("officers.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("officers.emptyDescription"),
        }}
      />
      <OfficerFormDialog officer={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <OfficerAssignmentsSheet officer={assignments} onOpenChange={(o) => !o && setAssignments(null)} />
    </>
  );
}
