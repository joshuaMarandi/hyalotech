"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Pencil, Plus, Receipt, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useCan } from "@/components/providers/session-provider";
import { useExpenseStructure, useLocalName, type ExpenseCategory, type ExpenseSubcategory } from "@/components/finance/expense-data";
import { createClient } from "@/lib/supabase/client";
import { expenseGroupSchema, type ExpenseGroupInput } from "@/lib/validation";

type Editing = { kind: "category"; row: ExpenseCategory } | { kind: "subcategory"; row: ExpenseSubcategory | null; category: string };

/**
 * Expense main categories and subcategories. They are switched off, never
 * deleted, so old expenses keep their names. Main categories are fixed at
 * eight; their names and order can change.
 */
export function ExpenseCategoriesSettings() {
  const t = useTranslations();
  const canEdit = useCan("settings", "edit");
  const structure = useExpenseStructure(true);
  const name = useLocalName();
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const categories = structure.data?.categories ?? [];
  const current = categories.find((c) => c.code === category) ?? categories[0];
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (structure.data?.subcategories ?? []).filter(
      (s) => s.category_code === current?.code && (!needle || [s.name_en, s.name_sw].some((v) => v.toLowerCase().includes(needle))),
    );
  }, [structure.data, current?.code, q]);

  if (structure.isPending) return <Skeleton className="h-64 w-full" />;
  if (structure.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{structure.error.message}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field className="w-full max-w-sm">
          <FieldLabel htmlFor="ec_cat">{t("finance.fields.mainCategory")}</FieldLabel>
          <Select value={current?.code ?? ""} onValueChange={setCategory}>
            <SelectTrigger id="ec_cat" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {`${c.position}. ${name(c)}${c.is_active ? "" : ` (${t("users.status.inactive")})`}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {canEdit && current ? (
          <Button variant="outline" onClick={() => setEditing({ kind: "category", row: current })}>
            <Pencil aria-hidden />
            {t("expenseCats.editCategory")}
          </Button>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <InputGroup className="w-full max-w-xs">
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput placeholder={t("expenseCats.search")} aria-label={t("expenseCats.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </InputGroup>
          {canEdit && current ? (
            <Button onClick={() => setEditing({ kind: "subcategory", row: null, category: current.code })}>
              <Plus aria-hidden />
              {t("expenseCats.addSub")}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <EmptyState icon={Receipt} title={q ? t("table.noMatches") : t("expenseCats.empty")} className="border-0" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 text-right">{t("expenseCats.fields.position")}</TableHead>
                <TableHead>{t("expenseCats.fields.nameEn")}</TableHead>
                <TableHead>{t("expenseCats.fields.nameSw")}</TableHead>
                <TableHead>{t("users.fields.status")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="text-right tabular-nums">{s.position}</TableCell>
                  <TableCell className="font-medium">{s.name_en}</TableCell>
                  <TableCell>{s.name_sw}</TableCell>
                  <TableCell>
                    <StatusBadge tone={s.is_active ? "success" : "neutral"}>{s.is_active ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>
                  </TableCell>
                  <TableCell>{canEdit ? <RowActions onEdit={() => setEditing({ kind: "subcategory", row: s, category: s.category_code })} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <GroupDialog editing={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function GroupDialog({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ExpenseGroupInput>({
    resolver: zodResolver(expenseGroupSchema),
    defaultValues: { category_code: "", name_en: "", name_sw: "", position: "100", is_active: true },
  });
  const { errors } = form.formState;
  const open = editing !== null;
  const isCategory = editing?.kind === "category";

  useEffect(() => {
    if (!editing) return;
    const row = editing.row;
    form.reset({
      category_code: editing.kind === "category" ? editing.row.code : editing.category,
      name_en: row?.name_en ?? "",
      name_sw: row?.name_sw ?? "",
      position: String(row?.position ?? 100),
      is_active: row?.is_active ?? true,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the last error once per opening
    setError(null);
  }, [editing, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!editing) return;
      const supabase = createClient();
      const values = { name_en: v.name_en.trim(), name_sw: v.name_sw.trim(), position: Number(v.position), is_active: v.is_active };
      const res =
        editing.kind === "category"
          ? await supabase.from("expense_categories").update(values).eq("code", editing.row.code)
          : editing.row
            ? await supabase.from("expense_subcategories").update(values).eq("id", editing.row.id)
            : await supabase.from("expense_subcategories").insert({ ...values, category_code: editing.category });
      if (res.error) return void setError(res.error.code === "23505" ? t("expenseCats.nameTaken") : res.error.message);
      toast.success(t("expenseCats.saved"));
      await queryClient.invalidateQueries({ queryKey: ["ref", "expense-structure"] });
      onClose();
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>
            {isCategory ? t("expenseCats.editCategory") : editing?.kind === "subcategory" && editing.row ? t("expenseCats.editSub") : t("expenseCats.addSub")}
          </DialogTitle>
          <DialogDescription>{t("expenseCats.formDescription")}</DialogDescription>
        </DialogHeader>
        <form id="expense-group-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.name_en)}>
              <FieldLabel htmlFor="eg_en">{t("expenseCats.fields.nameEn")} *</FieldLabel>
              <Input id="eg_en" aria-invalid={Boolean(errors.name_en)} {...form.register("name_en")} />
              <FormFieldError error={errors.name_en} />
            </Field>
            <Field data-invalid={Boolean(errors.name_sw)}>
              <FieldLabel htmlFor="eg_sw">{t("expenseCats.fields.nameSw")} *</FieldLabel>
              <Input id="eg_sw" aria-invalid={Boolean(errors.name_sw)} {...form.register("name_sw")} />
              <FormFieldError error={errors.name_sw} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.position)}>
                <FieldLabel htmlFor="eg_pos">{t("expenseCats.fields.position")} *</FieldLabel>
                <Input id="eg_pos" inputMode="numeric" aria-invalid={Boolean(errors.position)} {...form.register("position")} />
                <FormFieldError error={errors.position} />
              </Field>
              <Field orientation="horizontal" className="items-center self-end">
                <Controller
                  control={form.control}
                  name="is_active"
                  render={({ field }) => <Switch id="eg_active" checked={field.value} onCheckedChange={field.onChange} />}
                />
                <FieldLabel htmlFor="eg_active">{t("users.status.active")}</FieldLabel>
              </Field>
            </div>
            <FieldDescription>{t("expenseCats.inactiveHint")}</FieldDescription>
          </FieldGroup>
          {error ? (
            <p role="alert" className="mt-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">
              {error}
            </p>
          ) : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="expense-group-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
