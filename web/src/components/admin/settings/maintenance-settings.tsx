"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import { maintenanceSchema, type MaintenanceInput } from "@/lib/validation";

const KEY = "system.maintenance";

/**
 * Super Admin switch that stops everyone else from using the web app and
 * syncing the Android app (docs/decisions.md D-041).
 */
export function MaintenanceSettings() {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<MaintenanceInput | null>(null);
  const form = useForm<MaintenanceInput>({ resolver: zodResolver(maintenanceSchema), defaultValues: { enabled: false, message: "" } });
  const { errors, isDirty } = form.formState;

  const current = useQuery({
    queryKey: ["app-setting", KEY],
    queryFn: async () => {
      const { data, error } = await createClient().from("app_settings").select("value, updated_at").eq("key", KEY).maybeSingle();
      if (error) throw error;
      const v = (data?.value ?? {}) as { enabled?: unknown; message?: unknown };
      return {
        enabled: v.enabled === true,
        message: typeof v.message === "string" ? v.message : "",
        since: data?.updated_at ?? null,
      };
    },
  });

  useEffect(() => {
    if (current.data) form.reset({ enabled: current.data.enabled, message: current.data.message });
  }, [current.data, form]);

  const save = (v: MaintenanceInput) =>
    startTransition(async () => {
      const { error } = await createClient().from("app_settings").upsert({ key: KEY, value: v });
      if (error) return void toast.error(error.message);
      const switched = v.enabled !== current.data?.enabled;
      toast.success(switched ? t(v.enabled ? "settings.maintenanceSavedOn" : "settings.maintenanceSavedOff") : t("settings.maintenanceMessageSaved"));
      setConfirming(null);
      await queryClient.invalidateQueries({ queryKey: ["app-setting", KEY] });
      // The layout shows or hides the maintenance banner.
      router.refresh();
    });

  const onSubmit = form.handleSubmit((v) => {
    if (v.enabled !== current.data?.enabled) setConfirming(v);
    else save(v);
  });

  const live = current.data?.enabled ?? false;

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t("settings.maintenanceTitle")}</CardTitle>
          {current.data ? (
            <Badge variant={live ? "destructive" : "secondary"}>{live ? t("settings.maintenanceStateOn") : t("settings.maintenanceStateOff")}</Badge>
          ) : null}
        </div>
        <CardDescription>{t("settings.maintenanceDescription")}</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit} noValidate>
        <CardContent>
          {current.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <FieldGroup className="gap-6">
              <Controller
                control={form.control}
                name="enabled"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldLabel htmlFor="m_enabled">{t("settings.maintenanceSwitch")}</FieldLabel>
                      <FieldDescription>
                        {live && current.data?.since
                          ? t("settings.maintenanceSince", { time: format.dateTime(new Date(current.data.since), { dateStyle: "medium", timeStyle: "short" }) })
                          : t("settings.maintenanceSwitchHint")}
                      </FieldDescription>
                    </FieldContent>
                    <Switch id="m_enabled" checked={field.value} onCheckedChange={field.onChange} />
                  </Field>
                )}
              />
              <Field data-invalid={Boolean(errors.message)}>
                <FieldLabel htmlFor="m_message">{t("settings.maintenanceMessage")}</FieldLabel>
                <Textarea id="m_message" rows={3} aria-invalid={Boolean(errors.message)} {...form.register("message")} />
                {errors.message ? <FormFieldError error={errors.message} /> : <FieldDescription>{t("settings.maintenanceMessageHint")}</FieldDescription>}
              </Field>
            </FieldGroup>
          )}
        </CardContent>
        <CardFooter className="mt-6 justify-end">
          <Button type="submit" disabled={pending || !isDirty}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </CardFooter>
      </form>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t(confirming?.enabled ? "settings.maintenanceConfirmOnTitle" : "settings.maintenanceConfirmOffTitle")}
        description={t(confirming?.enabled ? "settings.maintenanceConfirmOnText" : "settings.maintenanceConfirmOffText")}
        confirmLabel={t(confirming?.enabled ? "settings.maintenanceTurnOn" : "settings.maintenanceTurnOff")}
        destructive={confirming?.enabled ?? false}
        pending={pending}
        onConfirm={() => confirming && save(confirming)}
      />
    </Card>
  );
}
