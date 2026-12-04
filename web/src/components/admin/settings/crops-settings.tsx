"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Plus, Search, Sprout } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/database.types";
import { cropSchema, type CropInput } from "@/lib/validation";

type CropRow = Tables<"crops">;

const empty: CropInput = { code: "", name_en: "", name_sw: "", sort_order: "", is_active: true };

/** Crop list used by farmer and farm forms. Crops are deactivated, never deleted, because records point at them. */
export function CropsSettings() {
  const t = useTranslations();
  const canEdit = useCan("settings", "edit");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; crop: CropRow | null }>({ open: false, crop: null });
  const crops = useQuery({
    queryKey: ["settings-crops"],
    queryFn: async () => {
      const { data, error } = await createClient().from("crops").select("*").order("sort_order").order("name_en");
      if (error) throw error;
      return data;
    },
  });
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (crops.data ?? []).filter((c) => !needle || [c.code, c.name_en, c.name_sw].some((v) => v.toLowerCase().includes(needle)));
  }, [crops.data, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InputGroup className="w-full max-w-xs">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput placeholder={t("settings.searchCrops")} aria-label={t("settings.searchCrops")} value={q} onChange={(e) => setQ(e.target.value)} />
        </InputGroup>
        {canEdit ? (
          <Button onClick={() => setDialog({ open: true, crop: null })}>
            <Plus aria-hidden />
            {t("settings.addCrop")}
          </Button>
        ) : null}
      </div>
      <div className="rounded-lg border bg-card">
        {crops.isPending ? (
          <Skeleton className="m-4 h-40" />
        ) : rows.length === 0 ? (
          <EmptyState icon={Sprout} title={q ? t("table.noMatches") : t("settings.noCrops")} className="border-0" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-primary">{t("settings.cropCode")}</TableHead>
                <TableHead className="text-primary">{t("settings.nameEn")}</TableHead>
                <TableHead className="text-primary">{t("settings.nameSw")}</TableHead>
                <TableHead className="text-primary">{t("settings.sortOrder")}</TableHead>
                <TableHead className="text-primary">{t("users.fields.status")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.code}>
                  <TableCell className="font-mono text-xs">{c.code}</TableCell>
                  <TableCell>{c.name_en}</TableCell>
                  <TableCell>{c.name_sw}</TableCell>
                  <TableCell className="tabular-nums">{c.sort_order}</TableCell>
                  <TableCell>
                    <StatusBadge tone={c.is_active ? "success" : "neutral"}>{c.is_active ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>
                  </TableCell>
                  <TableCell>{canEdit ? <RowActions onEdit={() => setDialog({ open: true, crop: c })} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <CropDialog open={dialog.open} crop={dialog.crop} onOpenChange={(open) => setDialog((s) => ({ ...s, open }))} />
    </div>
  );
}

function CropDialog({ open, crop, onOpenChange }: { open: boolean; crop: CropRow | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<CropInput>({ resolver: zodResolver(cropSchema), defaultValues: empty });
  const { errors } = form.formState;
  const editing = Boolean(crop);

  useEffect(() => {
    if (open)
      form.reset(crop ? { code: crop.code, name_en: crop.name_en, name_sw: crop.name_sw, sort_order: String(crop.sort_order), is_active: crop.is_active } : empty);
  }, [open, crop, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = { name_en: v.name_en, name_sw: v.name_sw, sort_order: v.sort_order ? Number(v.sort_order) : 0, is_active: v.is_active };
      const supabase = createClient();
      const { error } = editing ? await supabase.from("crops").update(row).eq("code", crop!.code) : await supabase.from("crops").insert({ ...row, code: v.code });
      if (error) {
        if (error.code === "23505") form.setError("code", { message: t("settings.cropCodeTaken") });
        else toast.error(error.message);
        return;
      }
      toast.success(editing ? t("settings.cropUpdated") : t("settings.cropAdded"));
      await queryClient.invalidateQueries({ queryKey: ["settings-crops"] });
      await queryClient.invalidateQueries({ queryKey: ["ref", "crops"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? t("settings.editCrop") : t("settings.addCrop")}</DialogTitle>
          <DialogDescription>{t("common.requiredHint")}</DialogDescription>
        </DialogHeader>
        <form id="crop-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.code)}>
              <FieldLabel htmlFor="c_code">{t("settings.cropCode")} *</FieldLabel>
              <Input id="c_code" className="font-mono" disabled={editing} aria-invalid={Boolean(errors.code)} {...form.register("code")} />
              {errors.code ? <FormFieldError error={errors.code} /> : <FieldDescription>{t("settings.cropCodeHint")}</FieldDescription>}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.name_en)}>
                <FieldLabel htmlFor="c_en">{t("settings.nameEn")} *</FieldLabel>
                <Input id="c_en" aria-invalid={Boolean(errors.name_en)} {...form.register("name_en")} />
                <FormFieldError error={errors.name_en} />
              </Field>
              <Field data-invalid={Boolean(errors.name_sw)}>
                <FieldLabel htmlFor="c_sw">{t("settings.nameSw")} *</FieldLabel>
                <Input id="c_sw" aria-invalid={Boolean(errors.name_sw)} {...form.register("name_sw")} />
                <FormFieldError error={errors.name_sw} />
              </Field>
            </div>
            <Field data-invalid={Boolean(errors.sort_order)}>
              <FieldLabel htmlFor="c_sort">{t("settings.sortOrder")}</FieldLabel>
              <Input id="c_sort" inputMode="numeric" className="w-28" aria-invalid={Boolean(errors.sort_order)} {...form.register("sort_order")} />
              <FormFieldError error={errors.sort_order} />
            </Field>
            <Controller
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border p-3">
                  <FieldContent>
                    <FieldLabel htmlFor="c_active">{t("settings.cropActive")}</FieldLabel>
                    <FieldDescription>{t("settings.cropActiveHint")}</FieldDescription>
                  </FieldContent>
                  <Switch id="c_active" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="crop-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
