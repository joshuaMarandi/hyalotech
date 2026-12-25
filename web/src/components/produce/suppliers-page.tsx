"use client";

import { useRouter } from "next/navigation";
import { Bookmark, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { FarmerCell, useCropOptions, useDay } from "@/components/finance/shared";
import { useCropNames, useRegions } from "@/hooks/use-reference";
import { suppliersDataset, type SupplierRow } from "@/lib/datasets";
import { SaveSupplierButton } from "./buyer-actions";
import { useKg, Verified } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, SupplierRow>();

/** Farmers who have produce on offer. With `saved`, only the buyer's saved suppliers. */
export function SuppliersPage({ saved = false }: { saved?: boolean }) {
  const t = useTranslations() as unknown as Translate;
  const router = useRouter();
  const kg = useKg();
  const day = useDay();
  const regions = useRegions();
  const cropOptions = useCropOptions();
  const cropName = useCropNames();

  const columns: DataTableColumn<SupplierRow>[] = [
    col.accessor("farmer_name", {
      header: t("produce.fields.supplier"),
      cell: (c) => (
        <div className="space-y-0.5">
          <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} />
          <Verified show={c.row.original.farmer_verified} label={t("produce.verifiedFarmer")} />
        </div>
      ),
    }),
    col.accessor("region_name", {
      header: t("produce.fields.location"),
      cell: (c) => <span className="text-sm">{[c.row.original.district_name, c.getValue()].filter(Boolean).join(", ")}</span>,
    }),
    col.accessor("crops", {
      header: t("produce.fields.crops"),
      cell: (c) => <span className="text-sm">{(c.getValue() ?? []).map((x: string) => cropName(x)).join(", ") || "-"}</span>,
    }),
    col.accessor("listing_count", { header: t("produce.fields.listings"), cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
    col.accessor("available_kg", { header: t("produce.fields.availableKg"), cell: (c) => <span className="whitespace-nowrap font-medium tabular-nums">{kg(c.getValue())}</span> }),
    col.accessor("last_listed_at", { header: t("produce.fields.lastListed"), cell: (c) => <span className="whitespace-nowrap text-sm">{day(c.getValue())}</span> }),
    col.display({
      id: "save",
      header: () => <span className="sr-only">{t("produce.suppliers.save")}</span>,
      cell: (c) => (
        <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
          <SaveSupplierButton farmerId={c.row.original.farmer_id ?? ""} saved={Boolean(c.row.original.saved)} size="icon-sm" />
        </div>
      ),
    }),
  ];

  return (
    <CrudPage
      title={saved ? t("nav.savedSuppliers") : t("nav.findSuppliers")}
      prefix={saved ? "produce.saved" : "produce.suppliers"}
      icon={saved ? Bookmark : Search}
      module="produce_listings"
      table="suppliers_list"
      dataset={suppliersDataset}
      datasetKey="suppliers"
      columns={columns}
      sortable={["farmer_name", "available_kg", "listing_count", "last_listed_at"]}
      noArchive
      canCreateOverride={false}
      fixedFilters={saved ? { saved: "yes" } : undefined}
      filters={[
        { key: "crop", label: t("produce.fields.crop"), options: cropOptions },
        { key: "region", label: t("produce.fields.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
        { key: "verified", label: t("produce.fields.farmerVerified"), options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
      ]}
      onRowClick={(r) => router.push(`/market?farmer=${r.farmer_id}`)}
    />
  );
}
