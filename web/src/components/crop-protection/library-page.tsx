"use client";

import { useState } from "react";
import { BookOpen, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { DataTable, dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { ExportMenu } from "@/components/shared/data-table/export-menu";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useList, useListState } from "@/components/shared/data-table/use-list";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { pestLibraryDataset, type PestLibraryRow } from "@/lib/datasets";
import { LibraryFormDialog } from "./library-form-dialog";

const col = createColumnHelper<typeof dataTableFeatures, PestLibraryRow>();
export const kindTone: Record<string, StatusTone> = { pest: "warning", disease: "danger", deficiency: "info" };

/** Pesticides that control one library entry. */
function usePesticidesFor(libraryId: string | null) {
  return useQuery({
    queryKey: ["pesticides-for", libraryId],
    enabled: Boolean(libraryId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("pesticide_targets")
        .select("pesticides(id, name, active_ingredient, rate, phi_days, who_class, is_active)")
        .eq("library_id", libraryId!);
      if (error) throw error;
      return data.flatMap((d) => (d.pesticides && d.pesticides.is_active ? [d.pesticides] : []));
    },
  });
}

export function LibraryEntryDetails({ entry }: { entry: PestLibraryRow }) {
  const t = useTranslations();
  const locale = useLocale();
  const cropName = useCropNames();
  const pesticides = usePesticidesFor(entry.id);
  const text = (k: "symptoms" | "prevention" | "control") => (locale === "sw" ? entry[`${k}_sw`] || entry[`${k}_en`] : entry[`${k}_en`] || entry[`${k}_sw`]);
  return (
    <div className="space-y-4 text-sm">
      {entry.crops.length ? <p className="text-muted-foreground">{entry.crops.map(cropName).join(", ")}</p> : null}
      {(["symptoms", "prevention", "control"] as const).map((k) =>
        text(k) ? (
          <section key={k} className="space-y-1">
            <h3 className="font-medium">{t(`library.sections.${k}`)}</h3>
            <p className="whitespace-pre-line text-muted-foreground">{text(k)}</p>
          </section>
        ) : null,
      )}
      <section className="space-y-2">
        <h3 className="font-medium">{t("library.sections.pesticides")}</h3>
        {pesticides.data?.length ? (
          <ul className="space-y-2">
            {pesticides.data.map((p) => (
              <li key={p.id} className="rounded-lg border p-3">
                <div className="font-medium">{p.name}</div>
                <div className="text-muted-foreground">
                  {p.active_ingredient}
                  {p.rate ? ` - ${p.rate}` : ""}
                  {p.phi_days !== null ? ` - ${t("pesticides.phiShort", { days: p.phi_days })}` : ""}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("library.noPesticides")}</p>
        )}
      </section>
    </div>
  );
}

export function LibraryPage() {
  const t = useTranslations();
  const locale = useLocale();
  const cropName = useCropNames();
  const crops = useCrops();
  const canCreate = useCan("pest_library", "create");
  const canEdit = useCan("pest_library", "edit");
  const { state, update, setFilter, reset } = useListState(pestLibraryDataset as never, { sort: { id: locale === "sw" ? "name_sw" : "name_en", desc: false } });
  const query = useList(pestLibraryDataset, state);
  const [dialog, setDialog] = useState<{ open: boolean; row: PestLibraryRow | null }>({ open: false, row: null });
  const [view, setView] = useState<PestLibraryRow | null>(null);

  const columns: DataTableColumn<PestLibraryRow>[] = [
    col.accessor(locale === "sw" ? "name_sw" : "name_en", {
      id: locale === "sw" ? "name_sw" : "name_en",
      header: t("library.fields.name"),
      cell: (c) => (
        <div className="min-w-44">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground italic">{c.row.original.scientific_name}</div>
        </div>
      ),
    }),
    col.accessor("kind", { header: t("library.fields.kind"), cell: (c) => <StatusBadge tone={kindTone[c.getValue()]}>{t(`library.kinds.${c.getValue() as "pest"}`)}</StatusBadge> }),
    col.accessor("crops", {
      header: t("library.fields.crops"),
      cell: (c) => <span className="text-sm">{c.getValue().length ? c.getValue().map(cropName).join(", ") : t("library.allCrops")}</span>,
    }),
    col.accessor("is_active", {
      header: t("library.fields.active"),
      cell: (c) => <StatusBadge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? t("products.active") : t("products.inactive")}</StatusBadge>,
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: (c) => <RowActions onView={() => setView(c.row.original)} onEdit={canEdit ? () => setDialog({ open: true, row: c.row.original }) : undefined} />,
    }),
  ];

  const filtered = state.q || Object.values(state.filters).some(Boolean);

  return (
    <>
      <PageHeader
        title={t("nav.pestLibrary")}
        description={t("library.description")}
        actions={
          <>
            {canCreate ? (
              <Button onClick={() => setDialog({ open: true, row: null })}>
                <Plus aria-hidden />
                {t("library.add")}
              </Button>
            ) : null}
          </>
        }
      />
      <DataTable
        tableId="pest-library"
        toolbar={<ExportMenu dataset="pest-library" module="pest_library" state={state} />}
        columns={columns}
        query={query}
        state={state}
        onStateChange={update}
        sortable={["name_en", "name_sw", "kind"]}
        searchPlaceholder={t("library.searchPlaceholder")}
        getRowId={(r) => r.id}
        onRowClick={(r) => setView(r)}
        filters={
          <>
            <FilterSelect
              label={t("library.fields.kind")}
              value={state.filters.kind}
              onChange={(v) => setFilter("kind", v)}
              options={(["pest", "disease", "deficiency"] as const).map((k) => ({ value: k, label: t(`library.kinds.${k}`) }))}
            />
            <FilterSelect
              label={t("soil.fields.crop")}
              value={state.filters.crop}
              onChange={(v) => setFilter("crop", v)}
              options={(crops.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
            />
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("table.reset")}
              </Button>
            ) : null}
          </>
        }
        empty={{ icon: BookOpen, title: filtered ? t("table.noMatches") : t("library.emptyTitle"), description: filtered ? t("table.noMatchesHint") : t("library.emptyDescription") }}
      />
      <Sheet open={Boolean(view)} onOpenChange={(o) => !o && setView(null)}>
        <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
          <SheetHeader className="border-b p-6">
            <SheetTitle>{view ? (locale === "sw" ? view.name_sw : view.name_en) : t("library.detailTitle")}</SheetTitle>
            <SheetDescription className="italic">{view?.scientific_name}</SheetDescription>
            {view ? (
              <div className="flex gap-2">
                <StatusBadge tone={kindTone[view.kind]}>{t(`library.kinds.${view.kind as "pest"}`)}</StatusBadge>
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDialog({ open: true, row: view });
                      setView(null);
                    }}
                  >
                    {t("common.edit")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-6">{view ? <LibraryEntryDetails entry={view} /> : null}</div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
      <LibraryFormDialog open={dialog.open} entry={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
    </>
  );
}
