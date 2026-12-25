"use client";

import { useEffect, useState, useTransition } from "react";
import { Wand2 } from "lucide-react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCropNames } from "@/hooks/use-reference";
import type { SaleRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import {
  HARVEST_UNITS,
  PAYMENT_METHODS,
  SALE_PAYMENT_STATUSES,
  SALE_POINTS,
  SALE_TYPES,
  saleSchema,
  toNumber,
  unitHasKg,
  type SaleInput,
} from "@/lib/validation";
import { today, useCropOptions, useMoney } from "./shared";

const NONE = "none";
const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const empty = (farmerId = ""): SaleInput => ({
  farmer_id: farmerId,
  farm_id: "",
  crop: "",
  variety: "",
  season: "",
  sold_on: today(),
  quantity: "",
  unit: "kg",
  weight_per_unit_kg: "",
  unit_price_tzs: "",
  buyer: "",
  payment_method: "",
  payment_status: "paid",
  amount_paid_tzs: "",
  sale_point: "",
  market: "",
  sale_type: "",
  notes: "",
});

/** kg of a quantity in a unit, or null when the weight per unit is missing. */
export function toKg(quantity: number | null, unit: string, weight: number | null): number | null {
  if (quantity === null || !Number.isFinite(quantity)) return null;
  if (unit === "kg") return quantity;
  if (unit === "tonnes") return quantity * 1000;
  return weight ? quantity * weight : null;
}

/** Fills batches oldest first until the sale's kg is covered. */
export function fillOldestFirst(batches: { id: string; remaining_kg: number }[], kg: number): Record<string, string> {
  const out: Record<string, string> = {};
  let left = kg;
  for (const b of batches) {
    if (left <= 0) break;
    const take = Math.min(left, Math.max(b.remaining_kg, 0));
    if (take > 0) {
      out[b.id] = String(round3(take));
      left = round3(left - take);
    }
  }
  return out;
}

type Batch = {
  id: string;
  harvested_on: string;
  farm_code: string;
  plot_name: string | null;
  crop: string | null;
  variety: string | null;
  grade: string | null;
  quantity_kg: number;
  remaining_kg: number;
};

function FormSelect({
  control,
  name,
  id,
  options,
  none,
  error,
}: {
  control: Control<SaleInput>;
  name: keyof SaleInput;
  id: string;
  options: { value: string; label: string }[];
  none?: string;
  error?: FieldError;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select value={String(field.value) || (none ? NONE : "")} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
          <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
            <SelectValue />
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
 * Records or edits a sale. The sale is taken from the farmer's harvest
 * batches, oldest first unless changed; the database refuses a sale larger
 * than the stock left.
 */
export function SaleFormDialog({
  open,
  sale,
  fromHarvest,
  onOpenChange,
}: {
  open: boolean;
  sale: SaleRow | null;
  /** Start a new sale from this batch of this farmer. */
  fromHarvest?: { id: string; farmer: FarmerOption; crop: string | null; unit: string; weight: number | null } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const money = useMoney();
  const cropName = useCropNames();
  const crops = useCropOptions();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SaleInput>({ resolver: zodResolver(saleSchema), defaultValues: empty() });
  const { errors } = form.formState;
  const editing = Boolean(sale);
  const [quantity, unit, weight, price, status, crop] = useWatch({
    control: form.control,
    name: ["quantity", "unit", "weight_per_unit_kg", "unit_price_tzs", "payment_status", "crop"],
  });

  const [openedFor, setOpenedFor] = useState<{ open: boolean; sale: SaleRow | null }>({ open: false, sale: null });
  if (open && (!openedFor.open || openedFor.sale !== sale)) {
    setOpenedFor({ open, sale });
    setError(null);
    setAlloc({});
    setManual(Boolean(sale));
    setFarmer(
      sale
        ? { id: sale.farmer_id ?? "", farmer_code: sale.farmer_code ?? "", full_name: sale.farmer_name ?? "", village_name: null }
        : (fromHarvest?.farmer ?? null),
    );
  } else if (!open && openedFor.open) {
    setOpenedFor({ open: false, sale: null });
  }

  useEffect(() => {
    if (!open) return;
    if (sale) {
      form.reset({
        farmer_id: sale.farmer_id ?? "",
        farm_id: sale.farm_id ?? "",
        crop: sale.crop ?? "",
        variety: sale.variety ?? "",
        season: sale.season ?? "",
        sold_on: sale.sold_on ?? today(),
        quantity: str(sale.quantity),
        unit: (sale.unit as SaleInput["unit"]) ?? "kg",
        weight_per_unit_kg: str(sale.weight_per_unit_kg),
        unit_price_tzs: str(sale.unit_price_tzs),
        buyer: sale.buyer ?? "",
        payment_method: sale.payment_method ?? "",
        payment_status: (sale.payment_status as SaleInput["payment_status"]) ?? "paid",
        amount_paid_tzs: sale.payment_status === "partial" ? str(sale.amount_paid_tzs) : "",
        sale_point: sale.sale_point ?? "",
        market: sale.market ?? "",
        sale_type: sale.sale_type ?? "",
        notes: sale.notes ?? "",
      });
    } else {
      form.reset({
        ...empty(fromHarvest?.farmer.id ?? ""),
        crop: fromHarvest?.crop ?? "",
        unit: (fromHarvest?.unit as SaleInput["unit"]) ?? "kg",
        weight_per_unit_kg: str(fromHarvest?.weight),
      });
    }
  }, [open, sale, fromHarvest, form]);

  const farmerId = farmer?.id ?? "";
  const batches = useQuery({
    queryKey: ["harvest-batches", farmerId, sale?.id ?? null],
    enabled: open && Boolean(farmerId),
    queryFn: async (): Promise<Batch[]> => {
      const { data, error } = await createClient().rpc("harvest_batches_available", { p_farmer: farmerId, p_except_sale: sale?.id ?? undefined });
      if (error) throw error;
      return (data ?? []).map((b) => ({
        ...b,
        id: b.id ?? "",
        harvested_on: b.harvested_on ?? "",
        farm_code: b.farm_code ?? "",
        quantity_kg: Number(b.quantity_kg),
        remaining_kg: Number(b.remaining_kg),
      }));
    },
  });
  // An edited sale starts from its saved batches.
  const saved = useQuery({
    queryKey: ["sale-allocations", sale?.id],
    enabled: open && Boolean(sale?.id),
    queryFn: async () => {
      const { data, error } = await createClient().from("sale_allocations").select("harvest_id, quantity_kg").eq("sale_id", sale?.id ?? "");
      if (error) throw error;
      return Object.fromEntries(data.map((a) => [a.harvest_id ?? "", String(Number(a.quantity_kg))]));
    },
  });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (saved.data && sale?.id && loadedFor !== sale.id) {
    setLoadedFor(sale.id);
    setAlloc(saved.data);
  }

  const shown = (batches.data ?? []).filter((b) => b.remaining_kg > 0.0005 || alloc[b.id]).filter((b) => !crop || !b.crop || b.crop === crop || alloc[b.id]);
  const saleKg = toKg(toNumber(quantity), unit, toNumber(weight));
  const allocated = round3(Object.values(alloc).reduce((sum, v) => sum + (toNumber(v) ?? 0), 0));
  const total = (toNumber(quantity) ?? 0) * (toNumber(price) ?? 0);

  // Oldest first until the user changes a batch by hand.
  const autoKey = `${saleKg}|${shown.map((b) => b.id).join(",")}`;
  const [autoFor, setAutoFor] = useState("");
  if (!manual && saleKg !== null && autoKey !== autoFor && batches.data) {
    setAutoFor(autoKey);
    // A sale started from a batch takes that batch first, then the oldest.
    const order = fromHarvest ? [...shown.filter((b) => b.id === fromHarvest.id), ...shown.filter((b) => b.id !== fromHarvest.id)] : shown;
    setAlloc(fillOldestFirst(order, saleKg));
  }

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      setError(null);
      const kg = toKg(toNumber(v.quantity), v.unit, toNumber(v.weight_per_unit_kg));
      const rows = Object.entries(alloc)
        .map(([harvest_id, q]) => ({ harvest_id, quantity_kg: toNumber(q) ?? 0 }))
        .filter((a) => a.quantity_kg > 0);
      if (shown.length > 0 && rows.length === 0) return void setError(t("finance.sales.chooseBatches"));
      if (rows.length > 0) {
        if (kg === null) return void setError(t("finance.sales.weightNeeded"));
        if (Math.abs(allocated - kg) > 0.001) return void setError(t("finance.sales.batchesMismatch", { batches: format.number(allocated), sale: format.number(round3(kg)) }));
      }
      const payload = {
        id: sale?.id ?? "",
        farmer_id: farmerId,
        crop: v.crop,
        variety: v.variety,
        season: v.season,
        sold_on: v.sold_on,
        quantity: toNumber(v.quantity),
        unit: v.unit,
        weight_per_unit_kg: unitHasKg(v.unit) ? "" : v.weight_per_unit_kg,
        unit_price_tzs: toNumber(v.unit_price_tzs),
        buyer: v.buyer,
        payment_method: v.payment_method,
        payment_status: v.payment_status,
        amount_paid_tzs: v.payment_status === "partial" ? v.amount_paid_tzs : "",
        sale_point: v.sale_point,
        market: v.market,
        sale_type: v.sale_type,
        notes: v.notes,
      };
      const res = await createClient().rpc("save_harvest_sale", { p_sale: payload, p_allocations: rows });
      if (res.error) return void setError(res.error.message);
      toast.success(t(editing ? "finance.sales.updated" : "finance.sales.created"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["list"] }),
        queryClient.invalidateQueries({ queryKey: ["harvest-batches"] }),
        queryClient.invalidateQueries({ queryKey: ["sale-allocations"] }),
        queryClient.invalidateQueries({ queryKey: ["harvest-summary"] }),
      ]);
      onOpenChange(false);
    }),
  );

  const units = HARVEST_UNITS.map((u) => ({ value: u, label: t(`finance.units.${u}`) }));
  const tx = t as unknown as (key: string) => string;
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: tx(`${ns}.${v}`) }));
  const kgText = (n: number) => `${format.number(round3(n), { maximumFractionDigits: 1 })} kg`;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        className="max-h-[94svh] w-[96vw] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,64rem)]"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-base">{t(editing ? "finance.sales.editTitle" : "finance.sales.addTitle")}</DialogTitle>
          <DialogDescription>{t("finance.sales.formDescription")}</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto px-5 py-4">
          <form id="sale-form" onSubmit={onSubmit} noValidate>
            <FieldGroup className="gap-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field data-invalid={Boolean(errors.farmer_id)}>
                  <FieldLabel htmlFor="s_farmer">{t("finance.fields.farmer")} *</FieldLabel>
                  <FarmerPicker
                    id="s_farmer"
                    value={farmer}
                    disabled={editing || Boolean(fromHarvest)}
                    invalid={Boolean(errors.farmer_id)}
                    onChange={(f) => {
                      setFarmer(f);
                      setAlloc({});
                      setManual(false);
                      form.setValue("farmer_id", f?.id ?? "", { shouldValidate: Boolean(f) });
                    }}
                  />
                  <FormFieldError error={errors.farmer_id} />
                </Field>
                <Field data-invalid={Boolean(errors.sold_on)}>
                  <FieldLabel htmlFor="s_date">{t("finance.fields.date")} *</FieldLabel>
                  <Input id="s_date" type="date" max={today()} aria-invalid={Boolean(errors.sold_on)} {...form.register("sold_on")} />
                  <FormFieldError error={errors.sold_on} />
                </Field>
                <Field data-invalid={Boolean(errors.buyer)}>
                  <FieldLabel htmlFor="s_buyer">{t("finance.fields.buyer")}</FieldLabel>
                  <Input id="s_buyer" {...form.register("buyer")} />
                  <FormFieldError error={errors.buyer} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="s_crop">{t("finance.fields.crop")}</FieldLabel>
                  <FormSelect control={form.control} name="crop" id="s_crop" options={crops} none={t("finance.fromBatch")} />
                </Field>
                <Field data-invalid={Boolean(errors.variety)}>
                  <FieldLabel htmlFor="s_variety">{t("finance.fields.variety")}</FieldLabel>
                  <Input id="s_variety" {...form.register("variety")} />
                  <FormFieldError error={errors.variety} />
                </Field>
                <Field data-invalid={Boolean(errors.season)}>
                  <FieldLabel htmlFor="s_season">{t("finance.fields.season")}</FieldLabel>
                  <Input id="s_season" {...form.register("season")} />
                  <FormFieldError error={errors.season} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field data-invalid={Boolean(errors.quantity)}>
                  <FieldLabel htmlFor="s_qty">{t("finance.fields.quantitySold")} *</FieldLabel>
                  <Input id="s_qty" inputMode="decimal" aria-invalid={Boolean(errors.quantity)} {...form.register("quantity")} />
                  <FormFieldError error={errors.quantity} />
                </Field>
                <Field data-invalid={Boolean(errors.unit)}>
                  <FieldLabel htmlFor="s_unit">{t("finance.fields.unit")} *</FieldLabel>
                  <FormSelect control={form.control} name="unit" id="s_unit" options={units} error={errors.unit} />
                </Field>
                {unitHasKg(unit) ? null : (
                  <Field data-invalid={Boolean(errors.weight_per_unit_kg)}>
                    <FieldLabel htmlFor="s_weight">{t("finance.fields.weightPerUnit")}</FieldLabel>
                    <Input id="s_weight" inputMode="decimal" aria-invalid={Boolean(errors.weight_per_unit_kg)} {...form.register("weight_per_unit_kg")} />
                    <FormFieldError error={errors.weight_per_unit_kg} />
                  </Field>
                )}
                <Field data-invalid={Boolean(errors.unit_price_tzs)}>
                  <FieldLabel htmlFor="s_price">{t("finance.fields.unitPriceTzs")} *</FieldLabel>
                  <Input id="s_price" inputMode="decimal" aria-invalid={Boolean(errors.unit_price_tzs)} {...form.register("unit_price_tzs")} />
                  <FormFieldError error={errors.unit_price_tzs} />
                </Field>
              </div>
              <p className="text-sm">
                {t("finance.sales.totalValue")}: <span className="font-semibold tabular-nums">{money(total)}</span>
                {saleKg !== null ? <span className="text-muted-foreground">{` · ${kgText(saleKg)}`}</span> : null}
              </p>

              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">{t("finance.sales.batches")}</h3>
                    <p className="text-xs text-muted-foreground">{t("finance.sales.batchesHint")}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saleKg === null || shown.length === 0}
                    onClick={() => {
                      setManual(false);
                      setAutoFor("");
                    }}
                  >
                    <Wand2 aria-hidden />
                    {t("finance.sales.oldestFirst")}
                  </Button>
                </div>
                {!farmerId ? (
                  <p className="text-sm text-muted-foreground">{t("finance.sales.pickFarmer")}</p>
                ) : batches.isPending ? (
                  <Spinner />
                ) : batches.isError ? (
                  <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{batches.error.message}</p>
                ) : shown.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("finance.sales.noBatches")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("finance.fields.harvestDate")}</TableHead>
                          <TableHead>{t("finance.fields.farmPlot")}</TableHead>
                          <TableHead>{t("finance.fields.crop")}</TableHead>
                          <TableHead className="text-right">{t("finance.fields.remainingStock")}</TableHead>
                          <TableHead className="w-36 text-right">{t("finance.sales.takeKg")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {shown.map((b) => (
                          <TableRow key={b.id}>
                            <TableCell className="whitespace-nowrap tabular-nums">{format.dateTime(new Date(`${b.harvested_on}T00:00:00`), { dateStyle: "medium" })}</TableCell>
                            <TableCell className="text-sm">{[b.farm_code, b.plot_name].filter(Boolean).join(" / ")}</TableCell>
                            <TableCell className="text-sm">{[cropName(b.crop), b.variety, b.grade ? t("finance.gradeShort", { grade: b.grade }) : null].filter(Boolean).join(" · ")}</TableCell>
                            <TableCell className="text-right tabular-nums">{kgText(b.remaining_kg)}</TableCell>
                            <TableCell className="text-right">
                              <Input
                                aria-label={t("finance.sales.takeFrom", { date: b.harvested_on })}
                                inputMode="decimal"
                                className="ml-auto w-28 text-right tabular-nums"
                                value={alloc[b.id] ?? ""}
                                onChange={(e) => {
                                  setManual(true);
                                  setAlloc((a) => ({ ...a, [b.id]: e.target.value }));
                                }}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {shown.length > 0 ? (
                  <p className={saleKg !== null && Math.abs(allocated - saleKg) > 0.001 ? "text-sm text-danger" : "text-sm text-muted-foreground"}>
                    {t("finance.sales.allocated", { batches: kgText(allocated), sale: saleKg !== null ? kgText(saleKg) : "-" })}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field>
                  <FieldLabel htmlFor="s_status">{t("finance.fields.paymentStatus")} *</FieldLabel>
                  <FormSelect control={form.control} name="payment_status" id="s_status" options={opts(SALE_PAYMENT_STATUSES, "finance.paymentStatuses")} />
                </Field>
                {status === "partial" ? (
                  <Field data-invalid={Boolean(errors.amount_paid_tzs)}>
                    <FieldLabel htmlFor="s_paid">{t("finance.fields.amountPaid")} *</FieldLabel>
                    <Input id="s_paid" inputMode="decimal" aria-invalid={Boolean(errors.amount_paid_tzs)} {...form.register("amount_paid_tzs")} />
                    <FormFieldError error={errors.amount_paid_tzs} />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel htmlFor="s_method">{t("finance.fields.paymentMethod")}</FieldLabel>
                  <FormSelect control={form.control} name="payment_method" id="s_method" options={opts(PAYMENT_METHODS, "finance.payments")} none={t("finance.notSet")} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="s_type">{t("finance.fields.saleType")}</FieldLabel>
                  <FormSelect control={form.control} name="sale_type" id="s_type" options={opts(SALE_TYPES, "finance.saleTypes")} none={t("finance.notSet")} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="s_point">{t("finance.fields.salePoint")}</FieldLabel>
                  <FormSelect control={form.control} name="sale_point" id="s_point" options={opts(SALE_POINTS, "finance.salePoints")} none={t("finance.notSet")} />
                </Field>
                <Field data-invalid={Boolean(errors.market)}>
                  <FieldLabel htmlFor="s_market">{t("finance.fields.market")}</FieldLabel>
                  <Input id="s_market" {...form.register("market")} />
                  <FieldDescription>{t("finance.marketHint")}</FieldDescription>
                  <FormFieldError error={errors.market} />
                </Field>
              </div>
              <Field data-invalid={Boolean(errors.notes)}>
                <FieldLabel htmlFor="s_notes">{t("finance.fields.notes")}</FieldLabel>
                <Textarea id="s_notes" rows={2} {...form.register("notes")} />
                <FormFieldError error={errors.notes} />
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
          <Button type="submit" form="sale-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
