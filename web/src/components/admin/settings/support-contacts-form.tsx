"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import { supportContactsSchema, type SupportContactsInput } from "@/lib/validation";

const KEY = "support.contacts";
const empty: SupportContactsInput = { phone: "", whatsapp: "", email: "" };

/** Support contacts shown to farmers and officers in the Android app. */
export function SupportContactsForm() {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const canEdit = useCan("settings", "edit");
  const [pending, startTransition] = useTransition();
  const form = useForm<SupportContactsInput>({ resolver: zodResolver(supportContactsSchema), defaultValues: empty });
  const { errors, isDirty } = form.formState;

  const current = useQuery({
    queryKey: ["app-setting", KEY],
    queryFn: async () => {
      const { data, error } = await createClient().from("app_settings").select("value").eq("key", KEY).maybeSingle();
      if (error) throw error;
      const v = (data?.value ?? {}) as Partial<Record<keyof SupportContactsInput, unknown>>;
      const str = (x: unknown) => (typeof x === "string" ? x : "");
      return { phone: str(v.phone), whatsapp: str(v.whatsapp), email: str(v.email) };
    },
  });

  useEffect(() => {
    if (current.data) form.reset(current.data);
  }, [current.data, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const { error } = await createClient().from("app_settings").upsert({ key: KEY, value: v });
      if (error) return void toast.error(error.message);
      toast.success(t("settings.contactsSaved"));
      await queryClient.invalidateQueries({ queryKey: ["app-setting", KEY] });
    }),
  );

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{t("settings.contactsTitle")}</CardTitle>
        <CardDescription>{t("settings.contactsDescription")}</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit} noValidate>
        <CardContent>
          {current.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <FieldGroup className="gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.phone)}>
                  <FieldLabel htmlFor="s_phone">{t("settings.supportPhone")}</FieldLabel>
                  <Input id="s_phone" type="tel" placeholder="+255" disabled={!canEdit} aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
                  <FormFieldError error={errors.phone} />
                </Field>
                <Field data-invalid={Boolean(errors.whatsapp)}>
                  <FieldLabel htmlFor="s_whatsapp">{t("settings.supportWhatsapp")}</FieldLabel>
                  <Input id="s_whatsapp" type="tel" placeholder="+255" disabled={!canEdit} aria-invalid={Boolean(errors.whatsapp)} {...form.register("whatsapp")} />
                  <FormFieldError error={errors.whatsapp} />
                </Field>
              </div>
              <Field data-invalid={Boolean(errors.email)}>
                <FieldLabel htmlFor="s_email">{t("settings.supportEmail")}</FieldLabel>
                <Input id="s_email" type="email" disabled={!canEdit} aria-invalid={Boolean(errors.email)} {...form.register("email")} />
                {errors.email ? <FormFieldError error={errors.email} /> : <FieldDescription>{t("settings.contactsHint")}</FieldDescription>}
              </Field>
            </FieldGroup>
          )}
        </CardContent>
        {canEdit ? (
          <CardFooter className="mt-6 justify-end">
            <Button type="submit" disabled={pending || !isDirty}>
              {pending ? <Spinner /> : null}
              {t("common.save")}
            </Button>
          </CardFooter>
        ) : null}
      </form>
    </Card>
  );
}
