"use client";

import { Pencil, Plus, Tractor, User } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordHistory } from "@/components/audit/record-history";
import { initials } from "@/components/layout/user-menu";
import { useCan } from "@/components/providers/session-provider";
import { VerifyFarmer } from "./verify-farmer-button";
import { useCropNames } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { FarmerListRow, FarmListRow } from "@/lib/datasets";
import { AreaValue } from "@/components/shared/area-value";

export function useFarmer(id: string | null) {
  return useQuery({
    queryKey: ["farmer", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("farmers_list").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      let photoUrl: string | null = null;
      if (data?.photo_path) {
        const { data: signed } = await supabase.storage.from("farmer-photos").createSignedUrl(data.photo_path, 3600);
        photoUrl = signed?.signedUrl ?? null;
      }
      return data ? { ...data, photoUrl } : null;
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

export function FarmerDetailSheet({
  farmerId,
  onOpenChange,
  onEdit,
  onAddFarm,
  onOpenFarm,
}: {
  farmerId: string | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (farmer: FarmerListRow) => void;
  onAddFarm: (farmer: FarmerListRow) => void;
  onOpenFarm: (farmId: string) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const canEdit = useCan("farmers", "edit");
  const canAddFarm = useCan("farms", "create");
  const farmer = useFarmer(farmerId);
  const farms = useQuery({
    queryKey: ["farmer-farms", farmerId],
    enabled: Boolean(farmerId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farm_plots_list")
        .select("id, farm_code, name, crop, size_ha, boundary_area_ha, village_name")
        .eq("farmer_id", farmerId!)
        .is("deleted_at", null)
        .order("farm_code");
      if (error) throw error;
      return data as Pick<FarmListRow, "id" | "farm_code" | "name" | "crop" | "size_ha" | "boundary_area_ha" | "village_name">[];
    },
  });
  const f = farmer.data;

  return (
    <Sheet open={Boolean(farmerId)} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
        <SheetHeader className="border-b p-6">
          {f ? (
            <div className="flex items-start gap-4 pr-8">
              <Avatar className="size-14 rounded-lg">
                {f.photoUrl ? <AvatarImage src={f.photoUrl} alt="" className="object-cover" /> : null}
                <AvatarFallback className="rounded-lg bg-primary text-primary-foreground">{initials(f.full_name ?? "", "F")}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 space-y-1">
                <SheetTitle className="truncate text-lg">{f.full_name}</SheetTitle>
                <SheetDescription className="font-mono text-xs">{f.farmer_code}</SheetDescription>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge tone={f.deleted_at ? "danger" : f.status === "active" ? "success" : "neutral"}>
                    {f.deleted_at ? t("common.archived") : t(`farmers.status.${f.status === "inactive" ? "inactive" : "active"}`)}
                  </StatusBadge>
                </div>
                {f.id && !f.deleted_at ? <VerifyFarmer farmerId={f.id} /> : null}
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
              <SheetTitle className="sr-only">{t("farmers.detailTitle")}</SheetTitle>
              <Skeleton className="h-14 w-64" />
            </>
          )}
        </SheetHeader>

        {f ? (
          <Tabs defaultValue="profile" className="min-h-0 flex-1 gap-0">
            <TabsList className="mx-6 mt-4">
              <TabsTrigger value="profile">{t("farmers.tabs.profile")}</TabsTrigger>
              <TabsTrigger value="farms">
                {t("farmers.tabs.farms")} ({f.farm_count ?? 0})
              </TabsTrigger>
              <TabsTrigger value="history">{t("farmers.tabs.history")}</TabsTrigger>
            </TabsList>
            <ScrollArea className="min-h-0 flex-1">
              <TabsContent value="profile" className="px-6 py-4">
                <dl className="divide-y">
                  <Detail label={t("farmers.fields.phone")}>
                    {f.phone ? (
                      <a className="text-brand-accent hover:underline" href={`tel:${f.phone.replace(/\s/g, "")}`}>
                        {f.phone}
                      </a>
                    ) : null}
                  </Detail>
                  <Detail label={t("farmers.fields.gender")}>{f.gender ? t(`farmers.gender.${f.gender as "female" | "male"}`) : null}</Detail>
                  <Detail label={t("farmers.fields.birthYear")}>{f.birth_year}</Detail>
                  <Detail label={t("farmers.fields.location")}>
                    {[f.village_name, f.ward_name, f.district_name, f.region_name].filter(Boolean).join(", ")}
                  </Detail>
                  <Detail label={t("farmers.fields.crops")}>{(f.crops ?? []).map((c) => cropName(c)).join(", ")}</Detail>
                  <Detail label={t("farmers.fields.language")}>{f.language ? t(`language.${f.language as "en" | "sw"}`) : null}</Detail>
                  <Detail label={t("farmers.fields.officer")}>{f.officer_names}</Detail>
                  <Detail label={t("farmers.fields.totalHa")}>{f.total_ha !== null ? format.number(Number(f.total_ha), { maximumFractionDigits: 2 }) : null}</Detail>
                  <Detail label={t("common.createdAt")}>
                    {f.created_at ? format.dateTime(new Date(f.created_at), { dateStyle: "medium" }) : null}
                  </Detail>
                </dl>
              </TabsContent>
              <TabsContent value="farms" className="space-y-3 px-6 py-4">
                {canAddFarm && !f.deleted_at ? (
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => onAddFarm(f)}>
                      <Plus aria-hidden />
                      {t("farms.add")}
                    </Button>
                  </div>
                ) : null}
                {farms.isPending ? (
                  <Skeleton className="h-24 w-full" />
                ) : farms.data?.length ? (
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-figure">{t("farms.fields.farmId")}</TableHead>
                          <TableHead className="text-figure">{t("farms.fields.crop")}</TableHead>
                          <TableHead className="text-right text-figure">{t("farms.fields.sizeHa")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {farms.data.map((p) => (
                          <TableRow key={p.id} className="cursor-pointer" onClick={() => p.id && onOpenFarm(p.id)}>
                            <TableCell>
                              <div className="font-mono text-xs">{p.farm_code}</div>
                              <div className="text-xs text-muted-foreground">{p.name}</div>
                            </TableCell>
                            <TableCell>{cropName(p.crop)}</TableCell>
                            <TableCell className="text-right">
                              <AreaValue m2={Number(p.size_ha ?? 0) * 10000} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <EmptyState icon={Tractor} title={t("farms.emptyForFarmer")} className="border-0" />
                )}
              </TabsContent>
              <TabsContent value="history" className="px-6 py-4">
                <RecordHistory table="farmers" recordId={f.id ?? ""} />
              </TabsContent>
            </ScrollArea>
          </Tabs>
        ) : farmer.isFetched && !f ? (
          <EmptyState icon={User} title={t("farmers.notFound")} className="m-6" />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
