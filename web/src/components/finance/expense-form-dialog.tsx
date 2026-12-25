"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Paperclip, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Controller, useForm, useWatch, type Control, type FieldError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropNames } from "@/hooks/use-reference";
import type { ExpenseRow } from "@/lib/datasets";
import { compressImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import { EXPENSE_UNITS, expenseSchema, toNumber, type ExpenseInput } from "@/lib/validation";
import { useExpenseItems, useExpenseStructure, useFarmPlots, useLocalName } from "./expense-data";
import { ExpenseReceipts, MAX_RECEIPT_BYTES, RECEIPT_BUCKET, RECEIPT_TYPES } from "./expense-receipts";
import { today, useCropOptions } from "./shared";

const NONE = "none";
const MAX_NEW_FILES = 5;
const DRAFT_KEY = "hyalo.draft.expenses.new";
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));

const empty = (): ExpenseInput => ({
  farmer_id: "",
  farm_id: "",
  plot_id: "",
  crop: "",
  season: "",
  spent_on: today(),
  category_code: "",
  subcategory_id: "",
  item: "",
  amount_tzs: "",
  quantity: "",
  quantity_unit: "",
  description: "",
  notes: "",
});

const fromRow = (r: ExpenseRow): ExpenseInput => ({
  farmer_id: r.farmer_id ?? "",
  farm_id: r.farm_id ?? "",
  plot_id: r.plot_id ?? "",
  crop: r.crop ?? "",
  season: r.season ?? "",
  spent_on: r.spent_on ?? today(),
  category_code: r.category_code ?? "",
  subcategory_id: r.subcategory_id ?? "",
  item: r.item_name ?? "",
  amount_tzs: str(r.amount_tzs),
  quantity: str(r.quantity),
  quantity_unit: r.quantity_unit ?? "",
  description: r.description ?? "",
  notes: r.notes ?? "",
});

/** A select bound to a form field, with an optional "none" choice. */
function FormSelect({
  control,
  name,
  id,
  options,
  none,
  placeholder,
  disabled,
  error,
  onPicked,
}: {
  control: Control<ExpenseInput>;
  name: keyof ExpenseInput;
  id: string;
  options: { value: string; label: string }[];
  none?: string;
  placeholder?: string;
  disabled?: boolean;
  error?: FieldError;
  onPicked?: (value: string) => void;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select
          value={field.value || (none ? NONE : "")}
          disabled={disabled}
          onValueChange={(v) => {
            const value = v === NONE ? "" : v;
            field.onChange(value);
            onPicked?.(value);
          }}
        >
          <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {none ? <SelectItem value={NONE}>{none}</SelectItem> : null}
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

/**
 * Adds or edits an expense: Main category > Subcategory > Expense item, the
 * farm and plot, quantity and unit, and receipts (photos or PDF).
 */
export function ExpenseFormDialog({
  open,
  expense,
  onOpenChange,
}: {
  open: boolean;
  expense: ExpenseRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const localName = useLocalName();
  const queryClient = useQueryClient();
  const structure = useExpenseStructure();
  const listId = useId();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const form = useForm<ExpenseInput>({ resolver: zodResolver(expenseSchema), defaultValues: empty() });
  const { errors } = form.formState;
  const editing = Boolean(expense);
  const [categoryCode, subcategoryId, farmId] = useWatch({ control: form.control, name: ["category_code", "subcategory_id", "farm_id"] });

  // Local state resets while rendering when the dialog opens; the form resets in an effect.
  const [openedFor, setOpenedFor] = useState<{ open: boolean; expense: ExpenseRow | null }>({ open: false, expense: null });
  if (open && (!openedFor.open || openedFor.expense !== expense)) {
    setOpenedFor({ open, expense });
    setFiles([]);
    setError(null);
    setFarmer(expense ? { id: expense.farmer_id ?? "", farmer_code: expense.farmer_code ?? "", full_name: expense.farmer_name ?? "", village_name: null } : null);
  } else if (!open && openedFor.open) {
    setOpenedFor({ open: false, expense: null });
  }

  useEffect(() => {
    if (!open) return;
    if (expense) {
      form.reset(fromRow(expense));
      return;
    }
    let values = empty();
    let fromDraft = false;
    try {
      const saved = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null");
      if (saved && typeof saved === "object") {
        values = { ...values, ...(saved as Partial<ExpenseInput>), farmer_id: "", farm_id: "", plot_id: "" };
        fromDraft = true;
      }
    } catch {
      // No draft.
    }
    form.reset(values);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the "restored" note once per opening
    setRestored(fromDraft);
  }, [open, expense, form]);

  // Keep what is typed for a new expense (the farmer is picked again).
  useEffect(() => {
    if (!open || editing) return;
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        try {
          window.localStorage.setItem(DRAFT_KEY, JSON.stringify(values));
        } catch {
          // Storage full or blocked: the draft is not kept.
        }
      },
    });
  }, [open, editing, form]);
  const clearDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Nothing to clear.
    }
  };

  const farms = useQuery({
    queryKey: ["farmer-farms", farmer?.id],
    enabled: Boolean(farmer?.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("farm_plots")
        .select("id, farm_code, name, crop, size_ha")
        .eq("farmer_id", farmer!.id)
        .is("deleted_at", null)
        .order("farm_code");
      if (error) throw error;
      return data;
    },
  });
  const plots = useFarmPlots(farmId);
  const items = useExpenseItems(subcategoryId);

  const categories = (structure.data?.categories ?? []).map((c) => ({ value: c.code, label: localName(c) }));
  const subcategories = (structure.data?.subcategories ?? [])
    .filter((s) => s.category_code === categoryCode)
    .map((s) => ({ value: s.id, label: localName(s) }));
  // An edited expense keeps a category or subcategory that was switched off since.
  if (expense?.category_code && !categories.some((c) => c.value === expense.category_code)) {
    categories.push({ value: expense.category_code, label: localName({ name_en: expense.category_name_en, name_sw: expense.category_name_sw }) });
  }
  if (expense?.subcategory_id && expense.category_code === categoryCode && !subcategories.some((s) => s.value === expense.subcategory_id)) {
    subcategories.push({ value: expense.subcategory_id, label: localName({ name_en: expense.subcategory_name_en, name_sw: expense.subcategory_name_sw }) });
  }
  const farmOptions = (farms.data ?? []).map((f) => ({
    value: f.id,
    label: `${f.farm_code}${f.name ? ` ${f.name}` : ""} - ${cropName(f.crop)}, ${format.number(Number(f.size_ha), { maximumFractionDigits: 2 })} ha`,
  }));
  if (expense?.farm_id && !farmOptions.some((f) => f.value === expense.farm_id)) farmOptions.push({ value: expense.farm_id, label: expense.farm_code ?? "" });
  const plotOptions = (plots.data ?? []).map((p) => ({
    value: p.id,
    label: `${p.is_whole_farm ? t("finance.wholeFarm") : p.name}${p.area_ha ? `, ${format.number(Number(p.area_ha), { maximumFractionDigits: 2 })} ha` : ""}`,
  }));
  const units = EXPENSE_UNITS.map((u) => ({ value: u, label: t(`finance.qtyUnits.${u}`) }));

  const addFiles = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const ok = picked.filter((f) => RECEIPT_TYPES.includes(f.type) && (f.type.startsWith("image/") || f.size <= MAX_RECEIPT_BYTES));
    if (ok.length < picked.length) toast.error(t("finance.receipts.badFile"));
    setFiles((cur) => [...cur, ...ok].slice(0, MAX_NEW_FILES));
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      setError(null);
      const supabase = createClient();
      let itemId: string | null = null;
      if (v.item && v.subcategory_id) {
        const res = await supabase.rpc("ensure_expense_item", { p_subcategory: v.subcategory_id, p_name: v.item });
        if (res.error) return void setError(res.error.message);
        itemId = res.data;
      }
      const row = {
        farmer_id: farmer?.id ?? expense?.farmer_id ?? v.farmer_id,
        farm_id: v.farm_id || null,
        plot_id: v.farm_id && v.plot_id ? v.plot_id : null,
        crop: v.crop || null,
        season: v.season || null,
        spent_on: v.spent_on,
        category_code: v.category_code,
        subcategory_id: v.subcategory_id || null,
        item_id: itemId,
        amount_tzs: toNumber(v.amount_tzs) ?? 0,
        quantity: toNumber(v.quantity),
        quantity_unit: v.quantity ? v.quantity_unit || null : null,
        description: v.description || null,
        notes: v.notes || null,
        needs_review: false,
      };
      const saved = expense?.id
        ? await supabase.from("farm_expenses").update(row).eq("id", expense.id).select("id").single()
        : // The old category is filled by the database from the new structure.
          await supabase.from("farm_expenses").insert({ ...row, category: null as unknown as string }).select("id").single();
      if (saved.error) return void setError(saved.error.message);

      for (const file of files) {
        const isImage = file.type.startsWith("image/");
        const body = isImage ? await compressImage(file) : file;
        const ext = isImage ? "jpg" : "pdf";
        const path = `${saved.data.id}/${crypto.randomUUID()}.${ext}`;
        const contentType = isImage ? "image/jpeg" : "application/pdf";
        const up = await supabase.storage.from(RECEIPT_BUCKET).upload(path, body, { contentType });
        const ins = up.error
          ? up
          : await supabase.from("farm_expense_receipts").insert({ expense_id: saved.data.id, storage_path: path, file_name: file.name.slice(0, 200), mime_type: contentType, size_bytes: body.size });
        if (ins.error) {
          await supabase.storage.from(RECEIPT_BUCKET).remove([path]);
          toast.error(t("finance.receipts.failed"));
          break;
        }
      }

      if (!editing) clearDraft();
      toast.success(t(editing ? "finance.expenses.updated" : "finance.expenses.created"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["list"] }),
        queryClient.invalidateQueries({ queryKey: ["expense-receipts"] }),
        queryClient.invalidateQueries({ queryKey: ["ref", "expense-items"] }),
      ]);
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        className="max-h-[94svh] w-[96vw] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,64rem)]"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-base">{t(editing ? "finance.expenses.editTitle" : "finance.expenses.addTitle")}</DialogTitle>
          <DialogDescription>{t("finance.expenses.formDescription")}</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto px-5 py-4">
          <form id="expense-form" onSubmit={onSubmit} noValidate>
            {restored ? (
              <p className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-info-bg p-2.5 text-xs text-info">
                {t("common.draftRestored")}
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs text-info underline"
                  onClick={() => {
                    clearDraft();
                    form.reset(empty());
                    setRestored(false);
                  }}
                >
                  {t("common.discardDraft")}
                </Button>
              </p>
            ) : null}
            <FieldGroup className="gap-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field data-invalid={Boolean(errors.farmer_id)}>
                  <FieldLabel htmlFor="e_farmer">{t("finance.fields.farmer")} *</FieldLabel>
                  <FarmerPicker
                    id="e_farmer"
                    value={farmer}
                    disabled={editing}
                    invalid={Boolean(errors.farmer_id)}
                    onChange={(f) => {
                      setFarmer(f);
                      form.setValue("farmer_id", f?.id ?? "", { shouldValidate: Boolean(f) });
                      form.setValue("farm_id", "");
                      form.setValue("plot_id", "");
                    }}
                  />
                  <FormFieldError error={errors.farmer_id} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="e_farm">{t("finance.fields.farm")}</FieldLabel>
                  <FormSelect
                    control={form.control}
                    name="farm_id"
                    id="e_farm"
                    options={farmOptions}
                    none={t("finance.allFarms")}
                    disabled={!farmer}
                    onPicked={() => form.setValue("plot_id", "")}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="e_plot">{t("finance.fields.plot")}</FieldLabel>
                  <FormSelect control={form.control} name="plot_id" id="e_plot" options={plotOptions} none={t("finance.wholeFarm")} disabled={!farmId} />
                  <FieldDescription>{farmId ? t("finance.plotHint") : t("finance.plotNeedsFarm")}</FieldDescription>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field data-invalid={Boolean(errors.category_code)}>
                  <FieldLabel htmlFor="e_cat">{t("finance.fields.mainCategory")} *</FieldLabel>
                  <FormSelect
                    control={form.control}
                    name="category_code"
                    id="e_cat"
                    options={categories}
                    placeholder={t("finance.chooseCategory")}
                    error={errors.category_code}
                    onPicked={() => {
                      form.setValue("subcategory_id", "");
                      form.setValue("item", "");
                    }}
                  />
                  <FormFieldError error={errors.category_code} />
                </Field>
                <Field data-invalid={Boolean(errors.subcategory_id)}>
                  <FieldLabel htmlFor="e_sub">{t("finance.fields.subcategory")}</FieldLabel>
                  <FormSelect
                    control={form.control}
                    name="subcategory_id"
                    id="e_sub"
                    options={subcategories}
                    none={t("finance.notSet")}
                    disabled={!categoryCode}
                    error={errors.subcategory_id}
                    onPicked={() => form.setValue("item", "")}
                  />
                  <FormFieldError error={errors.subcategory_id} />
                </Field>
                <Field data-invalid={Boolean(errors.item)}>
                  <FieldLabel htmlFor="e_item">{t("finance.fields.item")}</FieldLabel>
                  <Input id="e_item" list={listId} disabled={!subcategoryId} autoComplete="off" aria-invalid={Boolean(errors.item)} {...form.register("item")} />
                  <datalist id={listId}>
                    {(items.data ?? []).map((i) => (
                      <option key={i.id} value={i.name} />
                    ))}
                  </datalist>
                  <FieldDescription>{t("finance.itemHint")}</FieldDescription>
                  <FormFieldError error={errors.item} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field data-invalid={Boolean(errors.spent_on)}>
                  <FieldLabel htmlFor="e_date">{t("finance.fields.date")} *</FieldLabel>
                  <Input id="e_date" type="date" max={today()} aria-invalid={Boolean(errors.spent_on)} {...form.register("spent_on")} />
                  <FormFieldError error={errors.spent_on} />
                </Field>
                <Field data-invalid={Boolean(errors.amount_tzs)}>
                  <FieldLabel htmlFor="e_amount">{t("finance.fields.amountTzs")} *</FieldLabel>
                  <Input id="e_amount" inputMode="decimal" aria-invalid={Boolean(errors.amount_tzs)} {...form.register("amount_tzs")} />
                  <FormFieldError error={errors.amount_tzs} />
                </Field>
                <Field data-invalid={Boolean(errors.quantity)}>
                  <FieldLabel htmlFor="e_qty">{t("finance.fields.quantity")}</FieldLabel>
                  <Input id="e_qty" inputMode="decimal" aria-invalid={Boolean(errors.quantity)} {...form.register("quantity")} />
                  <FormFieldError error={errors.quantity} />
                </Field>
                <Field data-invalid={Boolean(errors.quantity_unit)}>
                  <FieldLabel htmlFor="e_unit">{t("finance.fields.unit")}</FieldLabel>
                  <FormSelect control={form.control} name="quantity_unit" id="e_unit" options={units} none={t("finance.notSet")} error={errors.quantity_unit} />
                  <FormFieldError error={errors.quantity_unit} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="e_crop">{t("finance.fields.crop")}</FieldLabel>
                  <FormSelect control={form.control} name="crop" id="e_crop" options={crops} none={t("finance.fromFarm")} />
                </Field>
                <Field data-invalid={Boolean(errors.season)}>
                  <FieldLabel htmlFor="e_season">{t("finance.fields.season")}</FieldLabel>
                  <Input id="e_season" {...form.register("season")} />
                  <FieldDescription>{t("finance.seasonHint")}</FieldDescription>
                  <FormFieldError error={errors.season} />
                </Field>
              </div>

              <Field data-invalid={Boolean(errors.description)}>
                <FieldLabel htmlFor="e_desc">{t("finance.fields.description")}</FieldLabel>
                <Input id="e_desc" {...form.register("description")} />
                <FormFieldError error={errors.description} />
              </Field>
              <Field data-invalid={Boolean(errors.notes)}>
                <FieldLabel htmlFor="e_notes">{t("finance.fields.notes")}</FieldLabel>
                <Textarea id="e_notes" rows={2} {...form.register("notes")} />
                <FormFieldError error={errors.notes} />
              </Field>

              <Field>
                <FieldLabel>{t("finance.receipts.title")}</FieldLabel>
                {expense?.id ? <ExpenseReceipts expenseId={expense.id} canEdit /> : null}
                {files.length ? (
                  <ul className="flex flex-wrap gap-2">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
                        <span className="max-w-48 truncate">{f.name}</span>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("common.remove")} onClick={() => setFiles((list) => list.filter((_, j) => j !== i))}>
                          <X aria-hidden />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div>
                  <Button type="button" variant="outline" size="sm" disabled={files.length >= MAX_NEW_FILES} onClick={() => fileRef.current?.click()}>
                    <Paperclip aria-hidden />
                    {t("finance.receipts.add")}
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={RECEIPT_TYPES.join(",")}
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
                <FieldDescription>{t("finance.receipts.hint")}</FieldDescription>
              </Field>
            </FieldGroup>
            {error ? (
              <p role="alert" className="mt-4 rounded-lg bg-danger-bg p-3 text-sm text-danger">
                {error}
              </p>
            ) : null}
          </form>
        </div>
        <DialogFooter className="border-t px-5 py-3">
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="expense-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
