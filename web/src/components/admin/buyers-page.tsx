"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Building2, ShieldOff, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { buyersDataset, type BuyerProfileRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { RegisterBuyerDialog } from "./register-buyer-dialog";

const col = createColumnHelper<typeof dataTableFeatures, BuyerProfileRow>();

/** Buyer business profiles. Staff check new (often self-registered) buyers and verify them. */
export function BuyersPage() {
  const t = useTranslations();
  const format = useFormatter();
  const canApprove = useCan("buyer_profiles", "approve");
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const { state, update, setFilter, reset } = useListState(buyersDataset as never);
  const query = useList(buyersDataset, state);
  const regions = useRegions();
  const [registering, setRegistering] = useState(false);

  function setVerified(row: BuyerProfileRow, verified: boolean) {
    if (!row.id) return;
    const id = row.id;
    start(async () => {
      const { error } = await createClient().rpc("set_buyer_verified", { p_buyer: id, p_verified: verified });
      if (error) {
        toast.error(t("buyers.failed"));
        return;
      }
      toast.success(verified ? t("buyers.verifiedToast", { name: row.business_name ?? "" }) : t("buyers.removedToast"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
    });
  }

  const columns: DataTableColumn<BuyerProfileRow>[] = [
    col.accessor("business_name", {
      header: t("buyers.fields.business"),
      cell: (c) => (
        <div className="min-w-44">
          <div className="font-medium">{c.getValue() || "-"}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.email}</div>
        </div>
      ),
    }),
    col.accessor("full_name", {
      header: t("buyers.fields.contact"),
      cell: (c) => (
        <div className="min-w-36">
          <div>{c.getValue() || c.row.original.contact_person || "-"}</div>
          <div className="text-xs text-muted-foreground">{c.row.original.phone}</div>
        </div>
      ),
    }),
    col.accessor("role_key", {
      header: t("buyers.fields.kind"),
      cell: (c) => {
        const role = c.getValue();
        const type = c.row.original.buyer_type;
        return (
          <div>
            <div>{role ? t(`produce.roleKinds.${role as "buyer"}`) : "-"}</div>
            {type ? <div className="text-xs text-muted-foreground">{t(`produce.buyerTypes.${type as "local"}`)}</div> : null}
          </div>
        );
      },
    }),
    col.accessor("region_name", {
      header: t("geo.region"),
      cell: (c) => [c.row.original.district_name, c.getValue()].filter(Boolean).join(", ") || <span className="text-muted-foreground">-</span>,
    }),
    col.accessor("created_at", {
      header: t("buyers.fields.registered"),
      cell: (c) => (
        <div className="whitespace-nowrap">
          <div>{c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : "-"}</div>
          {c.row.original.self_registered ? <div className="text-xs text-muted-foreground">{t("buyers.selfRegistered")}</div> : null}
        </div>
      ),
    }),
    col.accessor("verified_at", {
      header: t("buyers.fields.status"),
      cell: (c) =>
        c.getValue() ? <StatusBadge tone="success">{t("buyers.verified")}</StatusBadge> : <StatusBadge tone="warning">{t("buyers.notVerified")}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) =>
        canApprove ? (
          <RowActions>
            {c.row.original.verified_at ? (
              <DropdownMenuItem disabled={pending} onSelect={() => setVerified(c.row.original, false)}>
                <ShieldOff aria-hidden />
                {t("buyers.remove")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem disabled={pending} onSelect={() => setVerified(c.row.original, true)}>
                <BadgeCheck aria-hidden />
                {t("buyers.verify")}
              </DropdownMenuItem>
            )}
          </RowActions>
        ) : null,
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.buyers")}
        description={t("buyers.description")}
        actions={
          canApprove ? (
            <Button onClick={() => setRegistering(true)}>
              <UserPlus aria-hidden />
              {t("buyers.register.button")}
            </Button>
          ) : null
        }
      />
      <DataTable
        tableId="buyers"
        toolbar={<ExportMenu dataset="buyers" module="buyer_profiles" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["business_name", "created_at", "verified_at"]}
        searchPlaceholder={t("buyers.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        filters={
          <>
            <FilterSelect
              label={t("buyers.fields.status")}
              value={state.filters.verified}
              onChange={(v) => setFilter("verified", v)}
              options={[
                { value: "no", label: t("buyers.notVerified") },
                { value: "yes", label: t("buyers.verified") },
              ]}
              className="w-40"
            />
            <FilterSelect
              label={t("buyers.fields.kind")}
              value={state.filters.role}
              onChange={(v) => setFilter("role", v)}
              options={(["buyer", "aggregator", "distributor"] as const).map((k) => ({ value: k, label: t(`produce.roleKinds.${k}`) }))}
            />
            <FilterSelect
              label={t("geo.region")}
              value={state.filters.region}
              onChange={(v) => setFilter("region", v)}
              options={(regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{
          icon: Building2,
          title: filtered ? t("table.noMatches") : t("buyers.emptyTitle"),
          description: filtered ? t("table.noMatchesHint") : t("buyers.emptyDescription"),
        }}
      />
      <RegisterBuyerDialog open={registering} onOpenChange={setRegistering} />
    </>
  );
}
