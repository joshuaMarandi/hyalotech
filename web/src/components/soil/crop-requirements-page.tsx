"use client";

import { useState } from "react";
import { Package, Plus, Sprout, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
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
import { PRODUCT_KINDS, PRODUCT_STAGES, SOIL_PARAMETER_KEYS } from "@/lib/validation";
import { ProductFormDialog } from "./product-form-dialog";
import { RequirementFormDialog } from "./requirement-form-dialog";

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
  const [dialog, setDialog] = useState<{ open: boolean; row: CropRequirementRow | null }>({ open: false, row: null });
  const [remove, setRemove] = useState<CropRequirementRow | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (v: number | null) => (v === null ? "-" : format.number(v, { maximumFractionDigits: 3 }));

  const doRemove = async () => {
    if (!remove) return;
    setBusy(true);
    const { error } = await createClient().from("crop_requirements").delete().eq("id", remove.id);
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(t("reqs.deleted"));
    setRemove(null);
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const columns: DataTableColumn<CropRequirementRow>[] = [
    rcol.accessor("crop", { header: t("soil.fields.crop"), cell: (c) => <span className="font-medium">{cropName(c.getValue())}</span> }),
    rcol.accessor("parameter", {
      header: t("reqs.fields.parameter"),
      cell: (c) => (
        <div>
          {t(`soil.params.${c.getValue() as "ph"}`)}
          <span className="text-muted-foreground"> {c.row.original.unit !== "pH" ? `(${c.row.original.unit})` : null}</span>
        </div>
      ),
    }),
    rcol.display({
      id: "range",
      header: t("reqs.fields.thresholds"),
      cell: (c) => (
        <span className="tabular-nums whitespace-nowrap">
          {"< "}
          {n(c.row.original.deficient_below)} | {n(c.row.original.optimal_min)} - {n(c.row.original.optimal_max)}
        </span>
      ),
    }),
    rcol.display({
      id: "apply",
      header: t("reqs.fields.applyRates"),
      cell: (c) =>
        c.row.original.apply_nutrient ? (
          <span className="tabular-nums whitespace-nowrap">
            {t(`recs.nutrients.${c.row.original.apply_nutrient as "n"}`)}: {n(c.row.original.apply_deficient)} / {n(c.row.original.apply_low)} / {n(c.row.original.apply_optimal)} /{" "}
            {n(c.row.original.apply_high)}
          </span>
        ) : (
          <span className="text-muted-foreground">{t("reqs.adviceOnly")}</span>
        ),
    }),
    rcol.accessor("notes", {
      header: t("reqs.fields.review"),
      cell: (c) =>
        c.getValue()?.startsWith("Starting value") ? <StatusBadge tone="warning">{t("reqs.unconfirmed")}</StatusBadge> : <StatusBadge tone="success">{t("reqs.confirmed")}</StatusBadge>,
    }),
    rcol.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => (
        <RowActions onEdit={canEdit ? () => setDialog({ open: true, row: c.row.original }) : undefined}>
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
          <Button onClick={() => setDialog({ open: true, row: null })}>
            <Plus aria-hidden />
            {t("reqs.add")}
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
        sortable={["crop", "parameter"]}
        searchPlaceholder={t("reqs.searchPlaceholder")}
        getRowId={(r) => r.id}
        onRowClick={canEdit ? (r) => setDialog({ open: true, row: r }) : undefined}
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
              options={SOIL_PARAMETER_KEYS.map((p) => ({ value: p, label: t(`soil.params.${p}`) }))}
              className="w-44"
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
      <RequirementFormDialog open={dialog.open} requirement={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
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
        </TabsList>
        <TabsContent value="requirements" className="pt-4">
          <RequirementsTab />
        </TabsContent>
        <TabsContent value="products" className="pt-4">
          <ProductsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
