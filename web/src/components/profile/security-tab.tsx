"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validation";

export function SecurityTab() {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });
  const { errors } = form.formState;

  // Supabase Auth changes the password; the app never stores it.
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const { error } = await createClient().auth.updateUser({ password: values.password });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("profile.passwordChanged"));
      form.reset();
    }),
  );

  return (
    <Card className="max-w-xl">
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle>{t("profile.changePassword")}</CardTitle>
          <CardDescription>{t("profile.passwordHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.password)}>
              <FieldLabel htmlFor="new-password">{t("profile.newPassword")} *</FieldLabel>
              <Input id="new-password" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...form.register("password")} />
              {errors.password ? <FormFieldError error={errors.password} /> : <FieldDescription>{t("profile.passwordHint")}</FieldDescription>}
            </Field>
            <Field data-invalid={Boolean(errors.confirm)}>
              <FieldLabel htmlFor="confirm-password">{t("profile.confirmPassword")} *</FieldLabel>
              <Input id="confirm-password" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.confirm)} {...form.register("confirm")} />
              <FormFieldError error={errors.confirm} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end border-t pt-6">
          <Button type="submit" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("profile.changePassword")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
