"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { registerBuyer, type RegisterResult } from "@/lib/actions/register";
import { registerBuyerSchema, type RegisterBuyerInput } from "@/lib/validation";

type ErrorKey = Extract<RegisterResult, { ok: false }>["error"];
type TextName = "full_name" | "business_name" | "phone" | "email" | "password" | "confirm";

const AUTOCOMPLETE: Record<TextName, string> = {
  full_name: "name",
  business_name: "organization",
  phone: "tel",
  email: "email",
  password: "new-password",
  confirm: "new-password",
};
const TYPE: Partial<Record<TextName, string>> = { phone: "tel", email: "email", password: "password", confirm: "password" };

export function RegisterForm() {
  const t = useTranslations("register");
  const tp = useTranslations("produce");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();

  const form = useForm<RegisterBuyerInput>({
    resolver: zodResolver(registerBuyerSchema),
    defaultValues: { full_name: "", business_name: "", role_key: "buyer", buyer_type: "local", phone: "", email: "", password: "", confirm: "", website: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setError(undefined);
    start(async () => {
      const result = await registerBuyer(values);
      if (result.ok) {
        router.replace("/dashboard");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  });

  const text = (name: TextName, hint?: string) => (
    <Field data-invalid={Boolean(errors[name])}>
      <FieldLabel htmlFor={`rg_${name}`}>{t(`fields.${name}`)}</FieldLabel>
      <Input
        id={`rg_${name}`}
        type={TYPE[name] ?? "text"}
        autoComplete={AUTOCOMPLETE[name]}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `rg_${name}-error` : undefined}
        {...form.register(name)}
      />
      {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      <FormFieldError id={`rg_${name}-error`} error={errors[name]} />
    </Field>
  );

  const select = <N extends "role_key" | "buyer_type">(name: N, options: { value: RegisterBuyerInput[N]; label: string }[]) => (
    <Field>
      <FieldLabel htmlFor={`rg_${name}`}>{t(`fields.${name as "role_key" | "buyer_type"}`)}</FieldLabel>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger id={`rg_${name}`} className="w-full">
              <SelectValue />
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
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{t(`errors.${error}`)}</AlertDescription>
          </Alert>
        ) : null}
        {text("full_name")}
        {text("business_name")}
        <div className="grid gap-4 sm:grid-cols-2">
          {select("role_key", [
            { value: "buyer", label: tp("roleKinds.buyer") },
            { value: "aggregator", label: tp("roleKinds.aggregator") },
            { value: "distributor", label: tp("roleKinds.distributor") },
          ])}
          {select("buyer_type", [
            { value: "local", label: tp("buyerTypes.local") },
            { value: "exporter", label: tp("buyerTypes.exporter") },
          ])}
        </div>
        {text("phone")}
        {text("email", t("emailHint"))}
        {text("password", t("passwordHint"))}
        {text("confirm")}
        {/* Trap for form-filling scripts: hidden from people and screen readers. */}
        <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" {...form.register("website")} />
        <p className="text-xs text-muted-foreground">{t("verifyNote")}</p>
        <Button type="submit" className="h-10 w-full text-sm" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? t("creating") : t("create")}
        </Button>
      </FieldGroup>
    </form>
  );
}
