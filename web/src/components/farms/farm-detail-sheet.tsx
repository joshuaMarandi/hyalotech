"use client";

import dynamic from "next/dynamic";
import { MapPinOff, Pencil, Tractor } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames } from "@/hooks/use-reference";
import { isPolygon } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import type { FarmListRow } from "@/lib/datasets";
import { FarmPhotos } from "./farm-photos";
import { NdviSummary } from "@/components/map/ndvi-summary";
import { AreaValue } from "@/components/shared/area-value";

const FarmPreviewMap = dynamic(() => import("@/components/map/farm-preview-map").then((m) => m.FarmPreviewMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export function useFarm(id: string | null) {
  return useQuery({
    queryKey: ["farm", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient().from("farm_plots_list").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || "-"}</dd>
    </div>
  );
}

export function FarmDetailSheet({
  farmId,
  onOpenChange,
  onEdit,
  onOpenFarmer,
}: {
  farmId: string | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (farm: FarmListRow) => void;
  onOpenFarmer?: (farmerId: string) => void;
}) {
  const t = useTranslations();
  const cropName = useCropNames();
  const canEdit = useCan("farms", "edit");
  const farm = useFarm(farmId);
  const f = farm.data;
  const boundary = f && isPolygon(f.boundary) ? f.boundary : null;

  return (
    <Sheet open={Boolean(farmId)} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
        <SheetHeader className="border-b p-6">
          {f ? (
            <div className="flex items-start gap-4 pr-8">
              <div className="min-w-0 flex-1 space-y-1">
                <SheetTitle className="truncate text-lg">{f.name || cropName(f.crop)}</SheetTitle>
                <SheetDescription className="font-mono text-xs">{f.farm_code}</SheetDescription>
                <div className="flex flex-wrap gap-1.5">
                  {f.deleted_at ? <StatusBadge tone="danger">{t("common.archived")}</StatusBadge> : null}
                  <StatusBadge tone={boundary ? "success" : "warning"}>{boundary ? t("farms.mapped") : t("farms.notMapped")}</StatusBadge>
                </div>
              </div>
              {canEdit && !f.deleted_at ? (
                <Button size="sm" variant="outline" onClick={() => onEdit(f)}>
                  <Pencil aria-hidden />
                  {t("common.edit")}
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <SheetTitle className="sr-only">{t("farms.detailTitle")}</SheetTitle>
              <Skeleton className="h-12 w-64" />
            </>
          )}
        </SheetHeader>
        {f ? (
          <Tabs defaultValue="details" className="min-h-0 flex-1 gap-0">
            <TabsList className="mx-6 mt-4">
              <TabsTrigger value="details">{t("farms.tabs.details")}</TabsTrigger>
              <TabsTrigger value="photos">
                {t("farms.tabs.photos")} ({f.photo_count ?? 0})
              </TabsTrigger>
              <TabsTrigger value="history">{t("farms.tabs.history")}</TabsTrigger>
            </TabsList>
            <ScrollArea className="min-h-0 flex-1">
              <TabsContent value="details" className="space-y-4 px-6 py-4">
                <div className="h-56">
                  {boundary || (f.lat !== null && f.lng !== null) ? (
                    <FarmPreviewMap boundary={boundary} lat={f.lat} lng={f.lng} />
                  ) : (
                    <EmptyState icon={MapPinOff} title={t("farms.noLocation")} className="h-full" />
                  )}
                </div>
                <dl className="divide-y">
                  <Detail label={t("farms.fields.farmer")}>
                    {onOpenFarmer && f.farmer_id ? (
                      <button type="button" className="text-left text-brand-accent hover:underline" onClick={() => onOpenFarmer(f.farmer_id!)}>
                        {f.farmer_name} ({f.farmer_code})
                      </button>
                    ) : (
                      `${f.farmer_name ?? ""} (${f.farmer_code ?? ""})`
                    )}
                  </Detail>
                  <Detail label={t("farms.fields.crop")}>{cropName(f.crop)}</Detail>
                  <Detail label={t("farms.fields.sizeHa")}>{f.size_ha === null ? null : <AreaValue m2={Number(f.size_ha) * 10000} />}</Detail>
                  <Detail label={t("farms.fields.mappedHa")}>{f.boundary_area_ha === null ? null : <AreaValue m2={Number(f.boundary_area_ha) * 10000} />}</Detail>
                  <Detail label={t("farms.fields.gps")}>
                    {f.lat !== null && f.lng !== null ? `${f.lat}, ${f.lng}${f.gps_accuracy_m ? ` (${t("farms.accuracy", { m: f.gps_accuracy_m })})` : ""}` : null}
                  </Detail>
                  <Detail label={t("farms.fields.ownership")}>{f.ownership ? t(`farms.ownership.${f.ownership as "owned"}`) : null}</Detail>
                  <Detail label={t("farms.fields.ownershipNotes")}>{f.ownership_notes}</Detail>
                  <Detail label={t("farmers.fields.location")}>
                    {[f.village_name, f.ward_name, f.district_name, f.region_name].filter(Boolean).join(", ")}
                  </Detail>
                </dl>
                {f.id && boundary ? <NdviSummary kind="farm" id={f.id} /> : null}
              </TabsContent>
              <TabsContent value="photos" className="px-6 py-4">
                <FarmPhotos farmId={f.id ?? ""} canEdit={canEdit && !f.deleted_at} />
              </TabsContent>
              <TabsContent value="history" className="px-6 py-4">
                <RecordHistory table="farm_plots" recordId={f.id ?? ""} />
              </TabsContent>
            </ScrollArea>
          </Tabs>
        ) : farm.isFetched && !f ? (
          <EmptyState icon={Tractor} title={t("farms.notFound")} className="m-6" />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
