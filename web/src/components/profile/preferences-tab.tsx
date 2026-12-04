"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { locales } from "@/i18n/config";
import { updatePreferences } from "@/lib/actions/profile";
import { preferencesSchema, type PreferencesInput } from "@/lib/validation";

const channels = [
  { key: "email", label: "notifyEmail", hint: "notifyEmailHint" },
  { key: "in_app", label: "notifyInApp", hint: "notifyInAppHint" },
  { key: "sms", label: "notifySms", hint: "notifySmsHint" },
] as const;

export function PreferencesTab({ defaults }: { defaults: PreferencesInput }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const form = useForm<PreferencesInput>({ resolver: zodResolver(preferencesSchema), defaultValues: defaults });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updatePreferences(values);
      if (!result.ok) return void toast.error(t("common.somethingWrong"));
      toast.success(t("profile.preferencesSaved"));
      form.reset(values);
      router.refresh();
    }),
  );

  return (
    <Card className="max-w-2xl">
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle>{t("profile.tabs.preferences")}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Controller
              control={form.control}
              name="language"
              render={({ field }) => (
                <Field className="max-w-xs">
                  <FieldLabel htmlFor="language">{t("profile.language")}</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {locales.map((l) => (
                        <SelectItem key={l} value={l}>
                          {t(`language.${l}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            <FieldSeparator />
            <p className="text-sm font-medium">{t("profile.notifications")}</p>
            {channels.map((c) => (
              <Controller
                key={c.key}
                control={form.control}
                name={`notification_prefs.${c.key}`}
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel htmlFor={`notify-${c.key}`}>{t(`profile.${c.label}`)}</FieldLabel>
                      <FieldDescription>{t(`profile.${c.hint}`)}</FieldDescription>
                    </FieldContent>
                    <Switch id={`notify-${c.key}`} checked={field.value} onCheckedChange={field.onChange} />
                  </Field>
                )}
              />
            ))}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end border-t pt-6">
          <Button type="submit" disabled={pending || !form.formState.isDirty}>
            {pending ? <Spinner /> : null}
            {pending ? t("common.saving") : t("common.save")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
