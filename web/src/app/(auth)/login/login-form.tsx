"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { signIn, type SignInResult } from "@/lib/actions/auth";
import { signInSchema, type SignInInput } from "@/lib/validation";

type ErrorKey = Extract<SignInResult, { ok: false }>["error"];

const errorMessage = {
  invalid: "invalidCredentials",
  rate_limited: "tooManyAttempts",
  inactive: "accountInactive",
} as const satisfies Record<ErrorKey, string>;

export function LoginForm({ next, initialError, idle }: { next: string; initialError?: ErrorKey; idle?: boolean }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorKey | undefined>(initialError);

  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setError(undefined);
    startTransition(async () => {
      const result = await signIn(values);
      if (result.ok) {
        router.replace(next);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {idle && !error ? <p className="rounded-lg bg-info-bg p-3 text-sm text-info">{t("signedOutIdle")}</p> : null}
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{t(errorMessage[error])}</AlertDescription>
          </Alert>
        ) : null}

        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...form.register("email")}
          />
          <FormFieldError id="email-error" error={errors.email} />
        </Field>

        <Field data-invalid={Boolean(errors.password)}>
          <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "password-error" : undefined}
            {...form.register("password")}
          />
          <FormFieldError id="password-error" error={errors.password} />
        </Field>

        <Button type="submit" className="h-10 w-full text-sm" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? t("signingIn") : t("signIn")}
        </Button>
      </FieldGroup>
    </form>
  );
}
