"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Wheat } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { FarmerCell, useCropOptions, useDay, useMoney } from "@/components/finance/shared";
import { useCan } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { listingsDataset, type ListingRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { LISTING_STATUSES, PRODUCE_AVAILABILITY, PRODUCE_GRADES } from "@/lib/validation";
import { ListingFormDialog } from "./listing-form-dialog";
import { listingTone, useKg, Verified } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, ListingRow>();

/** Produce on offer to buyers, for farmers, their officers and staff (Part 6). */
export function ListingsPage() {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const day = useDay();
  const kg = useKg();
  const crops = useCropOptions();
  const regions = useRegions();
  const canVerify = useCan("produce_listings", "approve");
  const [dialog, setDialog] = useState<{ open: boolean; row: ListingRow | null }>({ open: false, row: null });
  const [verify, setVerify] = useState<ListingRow | null>(null);
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));

  const columns: DataTableColumn<ListingRow>[] = [
    col.accessor("listing_code", {
      header: t("produce.fields.code"),
      cell: (c) => (
        <div className="space-y-1">
          <div className="font-mono text-xs">{c.getValue()}</div>
          <StatusBadge tone={listingTone[c.row.original.status ?? ""] ?? "neutral"}>{t(`produce.statuses.${c.row.original.status}`)}</StatusBadge>
        </div>
      ),
    }),
    col.accessor("farmer_name", { header: t("produce.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("crop_name_en", {
      header: t("produce.fields.crop"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm">
            <div>{[c.getValue(), r.variety].filter(Boolean).join(" · ")}</div>
            <div className="text-xs text-muted-foreground">
              {t(`produce.availabilities.${r.availability}`)}
              {r.availability !== "ready_now" && r.available_from ? ` · ${day(r.available_from)}` : ""}
            </div>
          </div>
        );
      },
    }),
    col.accessor("available_kg", {
      header: t("produce.fields.availableKg"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div className="whitespace-nowrap font-medium">{kg(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{t("produce.ofListed", { kg: kg(c.row.original.quantity_kg) })}</div>
        </div>
      ),
    }),
    col.accessor("price_tzs", {
      header: t("produce.fields.price"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="text-sm whitespace-nowrap tabular-nums">
            {c.getValue() !== null ? `${money(c.getValue())} / ${t(`produce.units.${r.unit}`)}` : null}
            {r.price_negotiable ? <div className="text-xs text-muted-foreground">{t("produce.fields.negotiable")}</div> : null}
          </div>
        );
      },
    }),
    col.accessor("grade", {
      header: t("produce.fields.grade"),
      cell: (c) => {
        const r = c.row.original;
        return (
          <div className="space-y-0.5 text-sm">
            <div>{c.getValue() ? t(`produce.grades.${c.getValue()}`) : "-"}</div>
            <Verified show={Boolean(r.grade_verified_at)} label={t("produce.verified")} />
            {r.moisture_pct !== null ? <div className="text-xs text-muted-foreground">{t("produce.moistureShort", { pct: r.moisture_pct })}</div> : null}
          </div>
        );
      },
    }),
    col.accessor("pending_inquiries", {
      header: t("produce.fields.inquiries"),
      cell: (c) => (Number(c.getValue()) > 0 ? <StatusBadge tone="warning">{t("produce.pendingCount", { count: Number(c.getValue()) })}</StatusBadge> : null),
    }),
  ];

  return (
    <>
      <CrudPage
        title={t("nav.produceListings")}
        prefix="produce"
        icon={Wheat}
        module="produce_listings"
        table="produce_listings"
        dataset={listingsDataset}
        datasetKey="produce-listings"
        columns={columns}
        sortable={["created_at", "available_kg", "farmer_name", "price_tzs"]}
        filters={[
          { key: "status", label: t("produce.fields.status"), options: opts(LISTING_STATUSES, "produce.statuses") },
          { key: "crop", label: t("produce.fields.crop"), options: crops },
          { key: "availability", label: t("produce.fields.availability"), options: opts(PRODUCE_AVAILABILITY, "produce.availabilities") },
          { key: "grade", label: t("produce.fields.grade"), options: opts(PRODUCE_GRADES, "produce.grades") },
          { key: "verified", label: t("produce.fields.gradeVerified"), options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
          { key: "region", label: t("geo.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
        ]}
        customForm={{ onAdd: () => setDialog({ open: true, row: null }), onEdit: (row) => setDialog({ open: true, row }) }}
        rowActions={(r) =>
          canVerify && !r.deleted_at && (r.grade || r.moisture_pct !== null) ? (
            <DropdownMenuItem onSelect={() => setVerify(r)}>
              <BadgeCheck aria-hidden />
              {t("produce.verify.action")}
            </DropdownMenuItem>
          ) : null
        }
      />
      {dialog.open ? (
        <ListingFormDialog key={dialog.row?.id ?? "new"} open listing={dialog.row} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} />
      ) : null}
      {verify ? <VerifyDialog key={verify.id} listing={verify} onClose={() => setVerify(null)} /> : null}
    </>
  );
}

function VerifyDialog({ listing, onClose }: { listing: ListingRow; onClose: () => void }) {
  const t = useTranslations("produce");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const [grade, setGrade] = useState(Boolean(listing.grade_verified_at));
  const [moisture, setMoisture] = useState(Boolean(listing.moisture_verified_at));
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const { error } = await createClient().rpc("verify_listing", { p_listing: listing.id ?? "", p_grade: grade, p_moisture: moisture });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("verify.saved"));
      void queryClient.invalidateQueries({ queryKey: ["list"] });
      onClose();
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("verify.title", { code: listing.listing_code ?? "" })}</DialogTitle>
          <DialogDescription>{t("verify.text")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {listing.grade ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={grade} onCheckedChange={(v) => setGrade(v === true)} />
              {t("verify.grade", { grade: t(`grades.${listing.grade as "A"}`) })}
            </label>
          ) : null}
          {listing.moisture_pct !== null ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={moisture} onCheckedChange={(v) => setMoisture(v === true)} />
              {t("verify.moisture", { pct: listing.moisture_pct })}
            </label>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending ? tc("saving") : tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
