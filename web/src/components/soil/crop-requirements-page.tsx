"use client";

import { useState } from "react";
import { Package, Plus, Sprout, Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { cropRequirementsDataset, productsDataset, type CropRequirementRow, type FertilizerProductRow } from "@/lib/datasets";
import { PRODUCT_KINDS, PRODUCT_STAGES } from "@/lib/validation";
import { ProductFormDialog } from "./product-form-dialog";
import { ProgrammesTab } from "./programmes-tab";
import { RequirementFormDialog } from "./requirement-form-dialog";
import { useParameterName, useSoilParameters } from "./soil-data";

const rcol = createColumnHelper<typeof dataTableFeatures, CropRequirementRow>();
const pcol = createColumnHelper<typeof dataTableFeatures, FertilizerProductRow>();

function RequirementsTab() {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const crops = useCrops();
  const canCreate = useCan("crop_requirements", "create");
  const canEdit = useCan("crop_requirements", "edit");
  const canDelete = useCan("crop_requirements", "delete");
  const queryClient = useQueryClient();
  const { state, update, setFilter, reset } = useListState(cropRequirementsDataset as never);
  const query = useList(cropRequirementsDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; crop: string | null; rowId?: string | null }>({ open: false, crop: null });
  const locale = useLocale();
  const params = useSoilParameters();
  const name = useParameterName();
  const [remove, setRemove] = useState<CropRequirementRow | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (v: number | null) => (v === null ? "-" : format.number(v, { maximumFractionDigits: 3 }));

  const doRemove = async () => {
    if (!remove) return;
    setBusy(true);
    const { error } = await createClient().from("crop_requirements").delete().eq("id", remove.id ?? "");
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(t("reqs.deleted"));
    setRemove(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<CropRequirementRow>[] = [
    rcol.accessor("crop", { header: t("soil.fields.crop"), cell: (c) => <span className="font-medium">{cropName(c.getValue())}</span> }),
    rcol.accessor("parameter_code", {
      header: t("reqs.fields.parameter"),
      cell: (c) => (
        <div>
          <div className="font-medium">{(locale === "sw" ? c.row.original.parameter_name_sw : c.row.original.parameter_name_en) ?? c.row.original.parameter}</div>
          {c.row.original.parameter_category ? <div className="text-xs text-muted-foreground">{t(`soil.categories.${c.row.original.parameter_category as "macronutrient"}`)}</div> : null}
        </div>
      ),
    }),
    rcol.accessor("yield_target", {
      header: () => <div className="text-right">{t("reqs.targets.yieldColumn")}</div>,
      cell: (c) => (
        <div className="text-right tabular-nums">
          {c.getValue() === null ? "-" : t("reqs.targets.perAcre", { n: n(c.getValue()), unit: t(`reqs.targets.units.${(c.row.original.yield_unit ?? "kg") as "kg"}`) })}
        </div>
      ),
    }),
    rcol.accessor("duration_min_days", {
      header: () => <div className="text-right">{t("reqs.targets.durationColumn")}</div>,
      cell: (c) => {
        const lo = c.getValue();
        const hi = c.row.original.duration_max_days;
        return <div className="text-right tabular-nums">{lo === null && hi === null ? "-" : t("reqs.targets.days", { range: [lo, hi].filter((x) => x !== null).join("-") })}</div>;
      },
    }),
    rcol.accessor("unit", { header: t("reqs.fields.unit"), cell: (c) => c.getValue() || "-" }),
    rcol.accessor("optimal_min", { header: () => <div className="text-right">{t("reqs.fields.min")}</div>, cell: (c) => <div className="text-right tabular-nums">{n(c.getValue())}</div> }),
    rcol.accessor("optimal_max", { header: () => <div className="text-right">{t("reqs.fields.max")}</div>, cell: (c) => <div className="text-right tabular-nums">{n(c.getValue())}</div> }),
    rcol.accessor("notes", { header: t("reqs.fields.notes"), cell: (c) => <span className="line-clamp-2 text-muted-foreground">{c.getValue() || "-"}</span> }),
    rcol.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => (
        <RowActions onEdit={canEdit ? () => setDialog({ open: true, crop: null, rowId: c.row.original.id ?? null }) : undefined}>
          {canDelete ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setRemove(c.row.original)}>
              <Trash2 aria-hidden />
              {t("common.delete")}
            </DropdownMenuItem>
          ) : null}
        </RowActions>
      ),
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        {canCreate ? (
          <Button onClick={() => setDialog({ open: true, crop: state.filters.crop || null })}>
            <Plus aria-hidden />
            {t("reqs.simple.addParameter")}
          </Button>
        ) : null}
      </div>
      <DataTable
        tableId="crop-requirements"
        toolbar={<ExportMenu dataset="crop-requirements" module="crop_requirements" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["crop", "parameter_code"]}
        searchPlaceholder={t("reqs.searchPlaceholder")}
        getRowId={(r) => r.id ?? ""}
        onRowClick={canEdit ? (r) => setDialog({ open: true, crop: null, rowId: r.id ?? null }) : undefined}
        filters={
          <>
            <FilterSelect
              label={t("soil.fields.crop")}
              value={state.filters.crop}
              onChange={(v) => setFilter("crop", v)}
              options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
            />
            <FilterSelect
              label={t("reqs.fields.parameter")}
              value={state.filters.parameter}
              onChange={(v) => setFilter("parameter", v)}
              options={(params.data ?? []).filter((p) => p.kind === "numeric").map((p) => ({ value: p.code, label: name(p) }))}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: Sprout, title: filtered ? t("table.noMatches") : t("reqs.emptyTitle"), description: filtered ? t("table.noMatchesHint") : t("reqs.emptyDescription") }}
      />
      {canCreate ? (
        <div className="mt-3 flex justify-start">
          <Button variant="outline" onClick={() => setDialog({ open: true, crop: state.filters.crop || null })}>
            <Plus aria-hidden />
            {t("reqs.simple.addParameter")}
          </Button>
        </div>
      ) : null}
      <RequirementFormDialog open={dialog.open} crop={dialog.crop} rowId={dialog.rowId} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
      <ConfirmDialog
        open={Boolean(remove)}
        onOpenChange={(o) => !o && setRemove(null)}
        title={t("reqs.deleteTitle")}
        description={t("reqs.deleteDescription")}
        confirmLabel={t("common.delete")}
        pending={busy}
        onConfirm={() => void doRemove()}
      />
    </>
  );
}

function ProductsTab() {
  const t = useTranslations();
  const canCreate = useCan("crop_requirements", "create");
  const canEdit = useCan("crop_requirements", "edit");
  const queryClient = useQueryClient();
  const { state, update, setFilter, reset } = useListState(productsDataset as never);
  const query = useList(productsDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; row: FertilizerProductRow | null }>({ open: false, row: null });
  const [archive, setArchive] = useState<{ row: FertilizerProductRow; restore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const archived = state.filters.archived === "1";

  const doArchive = async () => {
    if (!archive) return;
    setBusy(true);
    const { error } = await createClient()
      .from("fertilizer_products")
      .update({ deleted_at: archive.restore ? null : new Date().toISOString() })
      .eq("id", archive.row.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(archive.restore ? t("products.restored") : t("products.archived"));
    setArchive(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<FertilizerProductRow>[] = [
    pcol.accessor("name", {
      header: t("products.fields.name"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          {c.row.original.brand ? <div className="text-xs text-muted-foreground">{c.row.original.brand}</div> : null}
          {c.row.original.confirm_status !== "confirmed" ? (
            <StatusBadge tone="warning" className="mt-1">
              {t(`products.confirm.${c.row.original.confirm_status as "confirm"}`)}
            </StatusBadge>
          ) : null}
        </div>
      ),
    }),
    pcol.accessor("kind", { header: t("products.fields.kind"), cell: (c) => t(`products.kinds.${c.getValue() as "fertilizer"}`) }),
    pcol.accessor("stage", { header: t("products.fields.stage"), cell: (c) => t(`products.stages.${c.getValue() as "planting"}`) }),
    pcol.display({
      id: "composition",
      header: t("products.fields.composition"),
      cell: (c) => (
        <span className="text-xs tabular-nums">
          {Object.entries((c.row.original.composition ?? {}) as Record<string, number>)
            .map(([k, v]) => `${t(`products.nutrients.${k as "n"}`)} ${v}%`)
            .join(", ")}
        </span>
      ),
    }),
    pcol.accessor("is_active", {
      header: t("products.fields.active"),
      cell: (c) =>
        c.row.original.deleted_at ? (
          <StatusBadge tone="danger">{t("common.archived")}</StatusBadge>
        ) : (
          <div className="flex flex-wrap gap-1">
            <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("products.active") : t("products.inactive")}</StatusBadge>
            {c.row.original.is_preferred ? <StatusBadge tone="info">{t("products.preferred")}</StatusBadge> : null}
          </div>
        ),
    }),
    pcol.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => {
        const row = c.row.original;
        return (
          <RowActions
            onEdit={canEdit && !row.deleted_at ? () => setDialog({ open: true, row }) : undefined}
            onArchive={canEdit && !row.deleted_at ? () => setArchive({ row, restore: false }) : undefined}
            onRestore={canEdit && row.deleted_at ? () => setArchive({ row, restore: true }) : undefined}
          />
        );
      },
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        {canCreate ? (
          <Button onClick={() => setDialog({ open: true, row: null })}>
            <Plus aria-hidden />
            {t("products.add")}
          </Button>
        ) : null}
      </div>
      <DataTable
        tableId="fertilizer-products"
        toolbar={<ExportMenu dataset="fertilizer-products" module="crop_requirements" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["name", "kind", "stage"]}
        searchPlaceholder={t("products.searchPlaceholder")}
        getRowId={(r) => r.id}
        onRowClick={canEdit ? (r) => !r.deleted_at && setDialog({ open: true, row: r }) : undefined}
        filters={
          <>
            <FilterSelect
              label={t("products.fields.kind")}
              value={state.filters.kind}
              onChange={(v) => setFilter("kind", v)}
              options={PRODUCT_KINDS.map((k) => ({ value: k, label: t(`products.kinds.${k}`) }))}
            />
            <FilterSelect
              label={t("products.fields.stage")}
              value={state.filters.stage}
              onChange={(v) => setFilter("stage", v)}
              options={PRODUCT_STAGES.map((k) => ({ value: k, label: t(`products.stages.${k}`) }))}
            />
            {canEdit ? (
              <Button variant={archived ? "secondary" : "ghost"} size="sm" onClick={() => setFilter("archived", archived ? undefined : "1")}>
                {archived ? t("common.showActive") : t("common.showArchived")}
              </Button>
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: Package, title: filtered ? t("table.noMatches") : t("products.emptyTitle"), description: filtered ? t("table.noMatchesHint") : t("products.emptyDescription") }}
      />
      <ProductFormDialog open={dialog.open} product={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
      <ConfirmDialog
        open={Boolean(archive)}
        onOpenChange={(o) => !o && setArchive(null)}
        title={archive?.restore ? t("products.restoreTitle", { name: archive.row.name }) : t("products.archiveTitle", { name: archive?.row.name ?? "" })}
        description={archive?.restore ? t("products.restoreDescription") : t("products.archiveDescription")}
        confirmLabel={archive?.restore ? t("common.restore") : t("common.archive")}
        destructive={!archive?.restore}
        pending={busy}
        onConfirm={() => void doArchive()}
      />
    </>
  );
}

export function CropRequirementsPage() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t("nav.cropRequirements")} description={t("reqs.description")} />
      <Tabs defaultValue="requirements">
        <TabsList>
          <TabsTrigger value="requirements">{t("reqs.tabs.requirements")}</TabsTrigger>
          <TabsTrigger value="products">{t("reqs.tabs.products")}</TabsTrigger>
          <TabsTrigger value="programmes">{t("reqs.tabs.programmes")}</TabsTrigger>
        </TabsList>
        <TabsContent value="requirements" className="pt-4">
          <RequirementsTab />
        </TabsContent>
        <TabsContent value="products" className="pt-4">
          <ProductsTab />
        </TabsContent>
        <TabsContent value="programmes" className="pt-4">
          <ProgrammesTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
