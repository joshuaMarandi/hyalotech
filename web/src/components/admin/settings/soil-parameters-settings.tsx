"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { FlaskRound, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useCan } from "@/components/providers/session-provider";
import { useParameterName, useSoilParameters, type SoilParameter } from "@/components/soil/soil-data";
import { createClient } from "@/lib/supabase/client";
import { soilParameterSchema, type SoilParameterInput } from "@/lib/validation";

const GROUPS = ["nutrient", "property", "description"] as const;

const empty: SoilParameterInput = {
  code: "",
  name_en: "",
  name_sw: "",
  unit: "",
  kind: "numeric",
  report_group: "nutrient",
  options: "",
  min_value: "",
  max_value: "",
  per_acre: false,
  ratable: true,
  display_order: "100",
  is_active: true,
};

const str = (v: number | null) => (v === null ? "" : String(v));

/** The soil test parameters labs enter and reports show. Parameters are switched off, never deleted. */
export function SoilParametersSettings() {
  const t = useTranslations();
  const canEdit = useCan("settings", "edit");
  const parameters = useSoilParameters(true);
  const name = useParameterName();
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; row: SoilParameter | null }>({ open: false, row: null });
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (parameters.data ?? []).filter((p) => !needle || [p.code, p.name_en, p.name_sw].some((v) => v.toLowerCase().includes(needle)));
  }, [parameters.data, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InputGroup className="w-full max-w-xs">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput placeholder={t("soilParams.search")} aria-label={t("soilParams.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        </InputGroup>
        {canEdit ? (
          <Button onClick={() => setDialog({ open: true, row: null })}>
            <Plus aria-hidden />
            {t("soilParams.add")}
          </Button>
        ) : null}
      </div>
      {parameters.isError ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{parameters.error.message}</p> : null}
      <div className="rounded-lg border bg-card">
        {parameters.isPending ? (
          <Skeleton className="m-4 h-40" />
        ) : rows.length === 0 ? (
          <EmptyState icon={FlaskRound} title={q ? t("table.noMatches") : t("soilParams.empty")} className="border-0" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 text-right">{t("soilParams.fields.order")}</TableHead>
                <TableHead>{t("soilParams.fields.name")}</TableHead>
                <TableHead>{t("soilParams.fields.unit")}</TableHead>
                <TableHead>{t("soilParams.fields.group")}</TableHead>
                <TableHead>{t("soilParams.fields.range")}</TableHead>
                <TableHead>{t("users.fields.status")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="text-right tabular-nums">{p.display_order}</TableCell>
                  <TableCell>
                    <div className="font-medium">{name(p)}</div>
                    <div className="font-mono text-xs text-muted-foreground">{p.code}</div>
                  </TableCell>
                  <TableCell>{p.unit || "-"}</TableCell>
                  <TableCell>{t(`soil.values.group.${p.report_group as "nutrient"}`)}</TableCell>
                  <TableCell className="tabular-nums">
                    {p.kind === "text" ? (p.options.length ? p.options.join(", ") : t("soilParams.freeText")) : p.min_value !== null || p.max_value !== null ? `${p.min_value ?? ""} - ${p.max_value ?? ""}` : "-"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>
                  </TableCell>
                  <TableCell>{canEdit ? <RowActions onEdit={() => setDialog({ open: true, row: p })} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <ParameterDialog open={dialog.open} row={dialog.row} onOpenChange={(open) => setDialog((s) => ({ ...s, open }))} />
    </div>
  );
}

function ParameterDialog({ open, row, onOpenChange }: { open: boolean; row: SoilParameter | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<SoilParameterInput>({ resolver: zodResolver(soilParameterSchema), defaultValues: empty });
  const { errors } = form.formState;
  const kind = useWatch({ control: form.control, name: "kind" });

  useEffect(() => {
    if (!open) return;
    form.reset(
      row
        ? {
            code: row.code,
            name_en: row.name_en,
            name_sw: row.name_sw,
            unit: row.unit,
            kind: row.kind as "numeric",
            report_group: row.report_group as "nutrient",
            options: row.options.join(", "),
            min_value: str(row.min_value),
            max_value: str(row.max_value),
            per_acre: row.per_acre,
            ratable: row.ratable,
            display_order: String(row.display_order),
            is_active: row.is_active,
          }
        : empty,
    );
  }, [open, row, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const numeric = v.kind === "numeric";
      const n = (x: string) => (x === "" ? null : Number(x.replace(",", ".")));
      const values = {
        name_en: v.name_en,
        name_sw: v.name_sw,
        unit: v.unit,
        kind: v.kind,
        report_group: v.report_group,
        options: numeric
          ? []
          : v.options
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean),
        min_value: numeric ? n(v.min_value) : null,
        max_value: numeric ? n(v.max_value) : null,
        per_acre: numeric && v.per_acre,
        ratable: numeric && v.ratable,
        display_order: Number(v.display_order),
        is_active: v.is_active,
      };
      const db = createClient();
      const { error } = row ? await db.from("soil_parameters").update(values).eq("id", row.id) : await db.from("soil_parameters").insert({ ...values, code: v.code });
      if (error) {
        if (error.code === "23505") form.setError("code", { message: t("soilParams.codeTaken") });
        else toast.error(error.message);
        return;
      }
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["ref", "soil-parameters"] });
      onOpenChange(false);
    }),
  );

  const toggle = (name: "per_acre" | "ratable" | "is_active", label: string, disabled = false) => (
    <Field orientation="horizontal">
      <Controller control={form.control} name={name} render={({ field }) => <Switch id={`sp_${name}`} checked={field.value} disabled={disabled} onCheckedChange={field.onChange} />} />
      <FieldLabel htmlFor={`sp_${name}`}>{label}</FieldLabel>
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{row ? t("soilParams.edit") : t("soilParams.add")}</DialogTitle>
          <DialogDescription>{t("soilParams.hint")}</DialogDescription>
        </DialogHeader>
        <form id="soil-param-form" onSubmit={onSubmit} noValidate className="max-h-[65vh] overflow-y-auto pr-1">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.code)}>
              <FieldLabel htmlFor="sp_code">{t("soilParams.fields.code")} *</FieldLabel>
              <Input id="sp_code" disabled={Boolean(row)} aria-invalid={Boolean(errors.code)} {...form.register("code")} />
              {row ? <FieldDescription>{t("soilParams.codeLocked")}</FieldDescription> : null}
              <FormFieldError error={errors.code} />
            </Field>
            <Field data-invalid={Boolean(errors.unit)}>
              <FieldLabel htmlFor="sp_unit">{t("soilParams.fields.unit")}</FieldLabel>
              <Input id="sp_unit" aria-invalid={Boolean(errors.unit)} {...form.register("unit")} />
              <FormFieldError error={errors.unit} />
            </Field>
            <Field data-invalid={Boolean(errors.name_en)}>
              <FieldLabel htmlFor="sp_name_en">{t("soilParams.fields.nameEn")} *</FieldLabel>
              <Input id="sp_name_en" aria-invalid={Boolean(errors.name_en)} {...form.register("name_en")} />
              <FormFieldError error={errors.name_en} />
            </Field>
            <Field data-invalid={Boolean(errors.name_sw)}>
              <FieldLabel htmlFor="sp_name_sw">{t("soilParams.fields.nameSw")} *</FieldLabel>
              <Input id="sp_name_sw" aria-invalid={Boolean(errors.name_sw)} {...form.register("name_sw")} />
              <FormFieldError error={errors.name_sw} />
            </Field>
            <Field>
              <FieldLabel htmlFor="sp_kind">{t("soilParams.fields.kind")}</FieldLabel>
              <Controller
                control={form.control}
                name="kind"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="sp_kind" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="numeric">{t("soilParams.kinds.numeric")}</SelectItem>
                      <SelectItem value="text">{t("soilParams.kinds.text")}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sp_group">{t("soilParams.fields.group")}</FieldLabel>
              <Controller
                control={form.control}
                name="report_group"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="sp_group" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GROUPS.map((g) => (
                        <SelectItem key={g} value={g}>
                          {t(`soil.values.group.${g}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            {kind === "numeric" ? (
              <>
                <Field data-invalid={Boolean(errors.min_value)}>
                  <FieldLabel htmlFor="sp_min">{t("soilParams.fields.min")}</FieldLabel>
                  <Input id="sp_min" inputMode="decimal" aria-invalid={Boolean(errors.min_value)} {...form.register("min_value")} />
                  <FormFieldError error={errors.min_value} />
                </Field>
                <Field data-invalid={Boolean(errors.max_value)}>
                  <FieldLabel htmlFor="sp_max">{t("soilParams.fields.max")}</FieldLabel>
                  <Input id="sp_max" inputMode="decimal" aria-invalid={Boolean(errors.max_value)} {...form.register("max_value")} />
                  <FormFieldError error={errors.max_value} />
                </Field>
              </>
            ) : (
              <Field className="sm:col-span-2" data-invalid={Boolean(errors.options)}>
                <FieldLabel htmlFor="sp_options">{t("soilParams.fields.options")}</FieldLabel>
                <Input id="sp_options" aria-invalid={Boolean(errors.options)} {...form.register("options")} />
                <FieldDescription>{t("soilParams.optionsHint")}</FieldDescription>
                <FormFieldError error={errors.options} />
              </Field>
            )}
            <Field data-invalid={Boolean(errors.display_order)}>
              <FieldLabel htmlFor="sp_order">{t("soilParams.fields.order")}</FieldLabel>
              <Input id="sp_order" inputMode="numeric" aria-invalid={Boolean(errors.display_order)} {...form.register("display_order")} />
              <FormFieldError error={errors.display_order} />
            </Field>
            <div className="space-y-3 sm:col-span-2">
              {toggle("per_acre", t("soilParams.fields.perAcre"), kind !== "numeric")}
              {toggle("ratable", t("soilParams.fields.ratable"), kind !== "numeric")}
              {toggle("is_active", t("users.status.active"))}
            </div>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="soil-param-form" disabled={pending}>
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
