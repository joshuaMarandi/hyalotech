"use client";

import { useState, useTransition } from "react";
import { Landmark, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { loansDataset, type LoanRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { LENDER_TYPES, LOAN_STATUSES, loanSchema, REPAYMENT_METHODS, repaymentSchema, type RepaymentInput } from "@/lib/validation";
import { FarmerCell, num, str, today, txt, useDay, useMoney } from "./shared";

const NONE = "__none__";
const col = createColumnHelper<typeof dataTableFeatures, LoanRow>();
const tone: Record<string, StatusTone> = { active: "info", repaid: "success", defaulted: "danger", written_off: "neutral" };

export function LoansPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const day = useDay();
  const regions = useRegions();
  const [open, setOpen] = useState<LoanRow | null>(null);
  const lenders = LENDER_TYPES.map((l) => ({ value: l, label: t(`finance.lenders.${l}`) }));
  const statuses = LOAN_STATUSES.map((s) => ({ value: s, label: t(`finance.loanStatuses.${s}`) }));

  const columns: DataTableColumn<LoanRow>[] = [
    col.accessor("loan_code", {
      header: t("finance.fields.loanCode"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{day(c.row.original.issued_on)}</div>
        </div>
      ),
    }),
    col.accessor("farmer_name", { header: t("finance.fields.farmer"), cell: (c) => <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} /> }),
    col.accessor("lender_name", {
      header: t("finance.fields.lender"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{t(`finance.lenders.${c.row.original.lender_type}`)}</div>
        </div>
      ),
    }),
    col.accessor("total_due_tzs", {
      header: t("finance.fields.totalDue"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div>{money(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">
            {t("finance.principalAndRate", { principal: money(c.row.original.principal_tzs), rate: Number(c.row.original.interest_rate_pct) })}
          </div>
        </div>
      ),
    }),
    col.accessor("balance_tzs", {
      header: t("finance.fields.balance"),
      cell: (c) => (
        <div className="text-sm tabular-nums">
          <div className="font-medium">{money(c.getValue())}</div>
          <div className="text-xs text-muted-foreground">{t("finance.paidSoFar", { paid: money(c.row.original.paid_tzs) })}</div>
        </div>
      ),
    }),
    col.accessor("due_on", {
      header: t("finance.fields.dueOn"),
      cell: (c) => (
        <div className="whitespace-nowrap text-sm">
          <div className="tabular-nums">{day(c.getValue())}</div>
          {c.row.original.is_overdue ? <StatusBadge tone="danger">{t("finance.overdue")}</StatusBadge> : null}
        </div>
      ),
    }),
    col.accessor("status", { header: t("finance.fields.status"), cell: (c) => <StatusBadge tone={tone[c.getValue() ?? ""] ?? "neutral"}>{t(`finance.loanStatuses.${c.getValue()}`)}</StatusBadge> }),
  ];

  const fields: FieldSpec[] = [
    { name: "farmer_id", label: t("finance.fields.farmer"), type: "farmer", required: true, disabledWhenEditing: true, span: "full" },
    { name: "lender_type", label: t("finance.fields.lenderType"), type: "select", options: lenders, required: true },
    { name: "lender_name", label: t("finance.fields.lender"), type: "text", required: true },
    { name: "principal_tzs", label: t("finance.fields.principalTzs"), type: "number", required: true, span: "third" },
    { name: "interest_rate_pct", label: t("finance.fields.interest"), type: "number", hint: t("finance.interestHint"), span: "third" },
    { name: "status", label: t("finance.fields.status"), type: "select", options: statuses, required: true, span: "third" },
    { name: "issued_on", label: t("finance.fields.issuedOn"), type: "date", required: true, max: today() },
    { name: "due_on", label: t("finance.fields.dueOn"), type: "date" },
    { name: "purpose", label: t("finance.fields.purpose"), type: "text", span: "full" },
    { name: "notes", label: t("finance.fields.notes"), type: "textarea", rows: 2, span: "full" },
  ];

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.loans")}
        prefix="finance.loans"
        icon={Landmark}
        module="loans"
        table="loans"
        dataset={loansDataset}
        datasetKey="loans"
        columns={columns}
        sortable={["issued_on", "farmer_name", "total_due_tzs", "balance_tzs", "due_on"]}
        filters={[
          { key: "status", label: t("finance.fields.status"), options: [...statuses, { value: "overdue", label: t("finance.overdue") }] },
          { key: "lender", label: t("finance.fields.lenderType"), options: lenders },
          { key: "region", label: t("geo.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
        ]}
        onRowClick={setOpen}
        form={{
          fields,
          schema: loanSchema,
          initialFarmer: (r) => (r.farmer_id ? { id: r.farmer_id, farmer_code: r.farmer_code ?? "", full_name: r.farmer_name ?? "", village_name: null } : null),
          toValues: (r) => ({
            farmer_id: r?.farmer_id ?? "",
            lender_type: r?.lender_type ?? "sacco",
            lender_name: r?.lender_name ?? "",
            purpose: r?.purpose ?? "",
            principal_tzs: str(r?.principal_tzs),
            interest_rate_pct: str(r?.interest_rate_pct ?? 0),
            issued_on: r?.issued_on ?? today(),
            due_on: r?.due_on ?? "",
            status: r?.status ?? "active",
            notes: r?.notes ?? "",
          }),
          toRow: (v) => ({
            farmer_id: v.farmer_id,
            lender_type: v.lender_type,
            lender_name: txt(v.lender_name),
            purpose: txt(v.purpose),
            principal_tzs: num(v.principal_tzs),
            interest_rate_pct: num(v.interest_rate_pct) ?? 0,
            issued_on: v.issued_on,
            due_on: txt(v.due_on),
            status: v.status,
            notes: txt(v.notes),
            // Set by the database; present only for the insert type.
            loan_code: "",
          }),
        }}
      />
      <RepaymentsDialog loan={open} onClose={() => setOpen(null)} />
    </>
  );
}

function RepaymentsDialog({ loan, onClose }: { loan: LoanRow | null; onClose: () => void }) {
  const t = useTranslations() as unknown as Translate;
  const money = useMoney();
  const day = useDay();
  const queryClient = useQueryClient();
  const canEdit = useCan("loans", "edit");
  const [pending, startTransition] = useTransition();
  const [remove, setRemove] = useState<string | null>(null);
  const form = useForm<RepaymentInput>({
    resolver: zodResolver(repaymentSchema) as Resolver<RepaymentInput>,
    defaultValues: { paid_on: today(), amount_tzs: "", method: "", reference: "", notes: "" },
  });
  const { errors } = form.formState;

  const payments = useQuery({
    queryKey: ["loan-repayments", loan?.id],
    enabled: Boolean(loan?.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("loan_repayments")
        .select("id, paid_on, amount_tzs, method, reference, notes")
        .eq("loan_id", loan!.id!)
        .order("paid_on", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["loan-repayments"] });
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const { error } = await createClient()
        .from("loan_repayments")
        .insert({
          loan_id: loan!.id!,
          paid_on: v.paid_on,
          amount_tzs: Number(v.amount_tzs.replace(",", ".")),
          method: v.method || null,
          reference: v.reference || null,
          notes: v.notes || null,
        });
      if (error) return void toast.error(error.message);
      toast.success(t("finance.repayments.recorded"));
      form.reset({ paid_on: today(), amount_tzs: "", method: "", reference: "", notes: "" });
      await refresh();
      onClose();
    }),
  );

  const doRemove = async () => {
    if (!remove) return;
    const { error } = await createClient().from("loan_repayments").delete().eq("id", remove);
    if (error) return void toast.error(error.message);
    toast.success(t("finance.repayments.deleted"));
    setRemove(null);
    await refresh();
  };

  return (
    <>
      <Dialog open={loan !== null} onOpenChange={(o) => !o && !pending && onClose()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("finance.repayments.title", { code: loan?.loan_code ?? "" })}</DialogTitle>
            <DialogDescription>
              {loan
                ? t("finance.repayments.summary", {
                    farmer: loan.farmer_name ?? "",
                    lender: loan.lender_name ?? "",
                    due: money(loan.total_due_tzs),
                    balance: money(loan.balance_tzs),
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          {canEdit && loan?.status === "active" ? (
            <form id="repayment-form" onSubmit={onSubmit} noValidate>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.paid_on)}>
                  <FieldLabel htmlFor="p_date">{t("finance.fields.date")} *</FieldLabel>
                  <Input id="p_date" type="date" max={today()} {...form.register("paid_on")} />
                  <FormFieldError error={errors.paid_on} />
                </Field>
                <Field data-invalid={Boolean(errors.amount_tzs)}>
                  <FieldLabel htmlFor="p_amount">{t("finance.fields.amountTzs")} *</FieldLabel>
                  <Input id="p_amount" inputMode="decimal" {...form.register("amount_tzs")} />
                  <FormFieldError error={errors.amount_tzs} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="p_method">{t("finance.fields.paymentMethod")}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="method"
                    render={({ field }) => (
                      <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                        <SelectTrigger id="p_method" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t("finance.notSet")}</SelectItem>
                          {REPAYMENT_METHODS.map((m) => (
                            <SelectItem key={m} value={m}>
                              {t(`finance.repaymentMethods.${m}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field data-invalid={Boolean(errors.reference)}>
                  <FieldLabel htmlFor="p_ref">{t("finance.fields.reference")}</FieldLabel>
                  <Input id="p_ref" {...form.register("reference")} />
                  <FormFieldError error={errors.reference} />
                </Field>
              </FieldGroup>
            </form>
          ) : null}
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("finance.repayments.history")}</h3>
            {payments.isLoading ? (
              <Spinner />
            ) : payments.data?.length ? (
              <ul className="divide-y rounded-lg border text-sm">
                {payments.data.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium tabular-nums">{money(p.amount_tzs)}</div>
                      <div className="text-xs text-muted-foreground">
                        {[day(p.paid_on), p.method ? t(`finance.repaymentMethods.${p.method}`) : null, p.reference].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    {canEdit ? (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("finance.repayments.delete")} onClick={() => setRemove(p.id)}>
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("finance.repayments.none")}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t("common.close")}
            </Button>
            {canEdit && loan?.status === "active" ? (
              <Button type="submit" form="repayment-form" disabled={pending}>
                {pending ? <Spinner /> : null}
                {t("finance.repayments.record")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={remove !== null}
        onOpenChange={(o) => !o && setRemove(null)}
        title={t("finance.repayments.deleteTitle")}
        description={t("finance.repayments.deleteText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={() => void doRemove()}
      />
    </>
  );
}
