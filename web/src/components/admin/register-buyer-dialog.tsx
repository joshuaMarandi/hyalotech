"use client";

import { TzRegionPick } from "@/components/forms/tz-location";
import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { staffBuyerSchema, type StaffBuyerInput } from "@/lib/validation";

const empty: StaffBuyerInput = { full_name: "", business_name: "", role_key: "aggregator", buyer_type: "local", phone: "", email: "", password: "", region_id: "" };

/** Staff register a crop aggregator, distributor or buyer. The account can sign in at once and is verified. */
export function RegisterBuyerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const form = useForm<StaffBuyerInput>({ resolver: zodResolver(staffBuyerSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset(empty);
  }, [open, form]);

  const onSubmit = form.handleSubmit((v) =>
    start(async () => {
      const res = await fetch("/api/v1/buyers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v) });
      const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
      if (!res.ok) {
        if (res.status === 409) return void form.setError("email", { message: t("buyers.register.emailTaken") });
        return void toast.error(body?.error?.message ?? t("common.error"));
      }
      toast.success(t("buyers.register.done", { name: v.business_name }));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  const select = (name: "role_key" | "buyer_type", options: { value: string; label: string }[], placeholder?: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Select value={field.value} onValueChange={field.onChange}>
          <SelectTrigger id={`rb_${name}`} className="w-full">
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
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

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("buyers.register.title")}</DialogTitle>
          <DialogDescription>{t("buyers.register.description")}</DialogDescription>
        </DialogHeader>
        <form id="register-buyer-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.business_name)}>
              <FieldLabel htmlFor="rb_business">{t("register.fields.business_name")} *</FieldLabel>
              <Input id="rb_business" {...form.register("business_name")} />
              <FormFieldError error={errors.business_name} />
            </Field>
            <Field data-invalid={Boolean(errors.full_name)}>
              <FieldLabel htmlFor="rb_name">{t("buyers.register.contactName")} *</FieldLabel>
              <Input id="rb_name" {...form.register("full_name")} />
              <FormFieldError error={errors.full_name} />
            </Field>
            <Field>
              <FieldLabel htmlFor="rb_role_key">{t("buyers.fields.kind")} *</FieldLabel>
              {select(
                "role_key",
                (["aggregator", "distributor", "buyer"] as const).map((r) => ({ value: r, label: t(`produce.roleKinds.${r}`) })),
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="rb_buyer_type">{t("buyers.fields.type")} *</FieldLabel>
              {select(
                "buyer_type",
                (["local", "exporter"] as const).map((r) => ({ value: r, label: t(`produce.buyerTypes.${r}`) })),
              )}
            </Field>
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="rb_phone">{t("register.fields.phone")} *</FieldLabel>
              <Input id="rb_phone" type="tel" {...form.register("phone")} />
              <FormFieldError error={errors.phone} />
            </Field>
            <Field>
              <FieldLabel htmlFor="rb_region_id">{t("geo.region")}</FieldLabel>
              <Controller
                control={form.control}
                name="region_id"
                render={({ field }) => (
                  <TzRegionPick id="rb_region_id" value={field.value ? Number(field.value) : null} onChange={(v) => field.onChange(v === null ? "" : String(v))} />
                )}
              />
            </Field>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor="rb_email">{t("register.fields.email")} *</FieldLabel>
              <Input id="rb_email" type="email" autoComplete="off" {...form.register("email")} />
              <FormFieldError error={errors.email} />
            </Field>
            <Field data-invalid={Boolean(errors.password)}>
              <FieldLabel htmlFor="rb_password">{t("buyers.register.password")} *</FieldLabel>
              <Input id="rb_password" type="password" autoComplete="new-password" {...form.register("password")} />
              <FieldDescription>{t("buyers.register.passwordHint")}</FieldDescription>
              <FormFieldError error={errors.password} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="register-buyer-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("buyers.register.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
