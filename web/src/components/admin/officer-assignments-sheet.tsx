"use client";

import { useState } from "react";
import { Plus, UserMinus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import type { OfficerListRow } from "@/lib/datasets";

/** Farmers assigned to one officer: add by search, end an assignment with confirmation. */
export function OfficerAssignmentsSheet({
  officer,
  onOpenChange,
}: {
  officer: OfficerListRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const canEdit = useCan("field_officers", "edit");
  const officerId = officer?.id ?? null;
  const [picked, setPicked] = useState<FarmerOption | null>(null);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<{ id: string; name: string } | null>(null);
  const [endPending, setEndPending] = useState(false);

  const farmers = useQuery({
    queryKey: ["officer-farmers", officerId],
    enabled: Boolean(officerId),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farmers_list")
        .select("id, farmer_code, full_name, village_name, district_name, officer_names")
        .contains("officer_ids", [officerId!])
        .is("deleted_at", null)
        .order("full_name")
        .limit(1000);
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["officer-farmers", officerId] });
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const add = async () => {
    if (!picked || !officerId) return;
    setAdding(true);
    const { error } = await createClient().from("officer_assignments").insert({ officer_id: officerId, farmer_id: picked.id });
    setAdding(false);
    if (error) return void toast.error(error.code === "23505" ? t("officers.alreadyAssigned") : error.message);
    toast.success(t("officers.assigned", { name: picked.full_name }));
    setPicked(null);
    await refresh();
  };

  const end = async () => {
    if (!ending || !officerId) return;
    setEndPending(true);
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await createClient()
      .from("officer_assignments")
      .update({ ends_on: today })
      .eq("officer_id", officerId)
      .eq("farmer_id", ending.id)
      .is("ends_on", null);
    setEndPending(false);
    if (error) return void toast.error(error.message);
    toast.success(t("officers.unassigned", { name: ending.name }));
    setEnding(null);
    await refresh();
  };

  return (
    <>
      <Sheet open={Boolean(officer)} onOpenChange={onOpenChange}>
        <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
          <SheetHeader className="border-b p-6">
            <SheetTitle>{t("officers.assignmentsTitle", { name: officer?.full_name || officer?.email || "" })}</SheetTitle>
            <SheetDescription>{t("officers.assignmentsDescription")}</SheetDescription>
          </SheetHeader>
          {canEdit ? (
            <div className="flex items-end gap-2 border-b p-6">
              <Field className="flex-1">
                <FieldLabel htmlFor="assign_farmer">{t("officers.addFarmer")}</FieldLabel>
                <FarmerPicker id="assign_farmer" value={picked} onChange={setPicked} />
              </Field>
              <Button disabled={!picked || adding} onClick={() => void add()}>
                {adding ? <Spinner /> : <Plus aria-hidden />}
                {t("officers.assign")}
              </Button>
            </div>
          ) : null}
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-6">
              {farmers.isPending ? (
                <Skeleton className="h-32 w-full" />
              ) : farmers.data?.length ? (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-figure">{t("farmers.fields.fullName")}</TableHead>
                        <TableHead className="text-figure">{t("geo.location")}</TableHead>
                        {canEdit ? <TableHead className="w-12"><span className="sr-only">{t("common.actions")}</span></TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {farmers.data.map((f) => (
                        <TableRow key={f.id}>
                          <TableCell>
                            <div className="font-medium">{f.full_name}</div>
                            <div className="font-mono text-xs text-muted-foreground">{f.farmer_code}</div>
                          </TableCell>
                          <TableCell className="text-sm">{[f.village_name, f.district_name].filter(Boolean).join(", ")}</TableCell>
                          {canEdit ? (
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={t("officers.endAssignment")}
                                onClick={() => f.id && setEnding({ id: f.id, name: f.full_name ?? "" })}
                              >
                                <UserMinus aria-hidden />
                              </Button>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <EmptyState icon={Users} title={t("officers.noFarmers")} description={canEdit ? t("officers.noFarmersHint") : undefined} />
              )}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={Boolean(ending)}
        onOpenChange={(o) => !o && setEnding(null)}
        title={t("officers.endTitle", { name: ending?.name ?? "" })}
        description={t("officers.endDescription")}
        confirmLabel={t("officers.endAssignment")}
        destructive
        pending={endPending}
        onConfirm={() => void end()}
      />
    </>
  );
}
