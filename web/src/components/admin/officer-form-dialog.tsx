"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useDistricts, useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { OfficerListRow } from "@/lib/datasets";
import { officerSchema, type OfficerInput } from "@/lib/validation";

const NONE = "none";

/** Officer record details. Name, email and phone belong to the user account. */
export function OfficerFormDialog({
  officer,
  onOpenChange,
}: {
  officer: OfficerListRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<OfficerInput>({
    resolver: zodResolver(officerSchema),
    defaultValues: { employee_no: "", region_id: null, district_id: null, is_active: true },
  });
  const { errors } = form.formState;
  const regionId = useWatch({ control: form.control, name: "region_id" });
  const regions = useRegions();
  const districts = useDistricts(regionId);

  useEffect(() => {
    if (officer)
      form.reset({
        employee_no: officer.employee_no ?? "",
        region_id: officer.region_id,
        district_id: officer.district_id,
        is_active: officer.is_active ?? true,
      });
  }, [officer, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const { error } = await createClient()
        .from("field_officers")
        .update({ employee_no: v.employee_no.trim() || null, region_id: v.region_id, district_id: v.district_id, is_active: v.is_active })
        .eq("id", officer!.id!);
      if (error) {
        if (error.code === "23505") form.setError("employee_no", { message: t("officers.employeeNoTaken") });
        else toast.error(error.message);
        return;
      }
      toast.success(t("officers.updated"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={Boolean(officer)} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("officers.editTitle", { name: officer?.full_name || officer?.email || "" })}</DialogTitle>
          <DialogDescription>{t("officers.editDescription")}</DialogDescription>
        </DialogHeader>
        <form id="officer-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.employee_no)}>
              <FieldLabel htmlFor="o_employee_no">{t("officers.fields.employeeNo")}</FieldLabel>
              <Input id="o_employee_no" aria-invalid={Boolean(errors.employee_no)} {...form.register("employee_no")} />
              <FormFieldError error={errors.employee_no} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="region_id"
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="o_region">{t("geo.region")}</FieldLabel>
                    <Select
                      value={field.value ? String(field.value) : NONE}
                      onValueChange={(v) => {
                        field.onChange(v === NONE ? null : Number(v));
                        form.setValue("district_id", null);
                      }}
                    >
                      <SelectTrigger id="o_region" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                        {(regions.data ?? []).map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="district_id"
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="o_district">{t("geo.district")}</FieldLabel>
                    <Select value={field.value ? String(field.value) : NONE} onValueChange={(v) => field.onChange(v === NONE ? null : Number(v))} disabled={!regionId}>
                      <SelectTrigger id="o_district" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                        {(districts.data ?? []).map((d) => (
                          <SelectItem key={d.id} value={String(d.id)}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              />
            </div>
            <Controller
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border p-3">
                  <FieldContent>
                    <FieldLabel htmlFor="o_active">{t("officers.fields.active")}</FieldLabel>
                    <FieldDescription>{t("officers.activeHint")}</FieldDescription>
                  </FieldContent>
                  <Switch id="o_active" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="officer-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
