"use client";

import { useState } from "react";
import { Plus, UserCog } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useRegions, useRoles } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { usersDataset, type UserListRow } from "@/lib/datasets";
import type { RoleKey } from "@/lib/types";
import { UserFormDialog } from "./user-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, UserListRow>();

export function UsersPage() {
  const t = useTranslations();
  const format = useFormatter();
  const canCreate = useCan("users", "create");
  const canEdit = useCan("users", "edit");
  const { state, update, setFilter, reset } = useListState(usersDataset as never);
  const query = useList(usersDataset, state);
  const regions = useRegions();
  const roles = useRoles();
  const [dialog, setDialog] = useState<{ open: boolean; user: UserListRow | null }>({ open: false, user: null });

  // Last sign-in comes from auth.users through a guarded function, for the rows on screen.
  const ids = (query.data?.rows ?? []).map((r) => r.id).filter((id): id is string => Boolean(id));
  const signIns = useQuery({
    queryKey: ["user-sign-ins", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("user_sign_in_info", { p_ids: ids });
      if (error) throw error;
      return new Map(data.map((d) => [d.id, d]));
    },
  });

  const columns: DataTableColumn<UserListRow>[] = [
    col.accessor("full_name", {
      header: t("users.fields.fullName"),
      cell: (c) => (
        <div className="min-w-44">
          <div className="font-medium">{c.getValue() || "-"}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.email}</div>
        </div>
      ),
    }),
    col.accessor("role_name", {
      header: t("users.fields.role"),
      cell: (c) => (c.row.original.role_key ? t(`roles.${c.row.original.role_key as RoleKey}`) : c.getValue()),
    }),
    col.accessor("region_name", { header: t("geo.region"), cell: (c) => c.getValue() ?? <span className="text-muted-foreground">{t("users.allRegions")}</span> }),
    col.accessor("phone", { header: t("users.fields.phone"), cell: (c) => c.getValue() ?? "-" }),
    col.display({
      id: "last_sign_in",
      header: t("users.fields.lastSignIn"),
      cell: (c) => {
        const at = signIns.data?.get(c.row.original.id ?? "")?.last_sign_in_at;
        return at ? format.relativeTime(new Date(at)) : <span className="text-muted-foreground">{t("users.never")}</span>;
      },
    }),
    col.accessor("is_active", {
      header: t("users.fields.status"),
      cell: (c) => <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => <RowActions onEdit={canEdit ? () => setDialog({ open: true, user: c.row.original }) : undefined} />,
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.users")}
        description={query.data ? t("users.count", { count: query.data.total }) : t("users.description")}
        actions={
          <>
            <ExportMenu dataset="users" module="users" state={state} />
            {canCreate ? (
              <Button onClick={() => setDialog({ open: true, user: null })}>
                <Plus aria-hidden />
                {t("users.add")}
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
        sortable={["full_name", "role_name", "region_name"]}
        searchPlaceholder={t("users.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={canEdit ? (r) => setDialog({ open: true, user: r }) : undefined}
        filters={
          <>
            <FilterSelect
              label={t("users.fields.role")}
              value={state.filters.role}
              onChange={(v) => setFilter("role", v)}
              options={(roles.data ?? []).map((r) => ({ value: r.key, label: t(`roles.${r.key as RoleKey}`) }))}
              className="w-44"
            />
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
          icon: UserCog,
          title: filtered ? t("table.noMatches") : t("users.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : undefined,
        }}
      />
      <UserFormDialog open={dialog.open} user={dialog.user} onOpenChange={(open) => setDialog((s) => ({ ...s, open }))} />
    </>
  );
}
