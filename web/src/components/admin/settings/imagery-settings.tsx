"use client";

import { useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { IMAGERY_DEFAULTS, IMAGERY_SETTINGS_KEY, type ImagerySettings } from "@/lib/imagery/settings";
import { createClient } from "@/lib/supabase/client";

const CLOUD = [10, 20, 30, 50] as const;
const DAYS = [14, 30, 60, 90] as const;

/** Cloud limit and "recent" window used to choose the satellite image shown on maps. */
export function ImagerySettingsCard() {
  const t = useTranslations("settings.imagery");
  const qc = useQueryClient();
  const [pending, startTransition] = useTransition();
  const q = useQuery({
    queryKey: ["app-setting", IMAGERY_SETTINGS_KEY],
    queryFn: async () => {
      const { data, error } = await createClient().from("app_settings").select("value").eq("key", IMAGERY_SETTINGS_KEY).maybeSingle();
      if (error) throw error;
      return { ...IMAGERY_DEFAULTS, ...((data?.value ?? {}) as Partial<ImagerySettings>) };
    },
  });

  const save = (patch: Partial<ImagerySettings>) =>
    startTransition(async () => {
      const value = { ...(q.data ?? IMAGERY_DEFAULTS), ...patch };
      const { error } = await createClient().from("app_settings").upsert({ key: IMAGERY_SETTINGS_KEY, value });
      if (error) return void toast.error(error.message);
      toast.success(t("saved"));
      await qc.invalidateQueries({ queryKey: ["app-setting", IMAGERY_SETTINGS_KEY] });
      await qc.invalidateQueries({ queryKey: ["imagery-scenes"] });
    });

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {q.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : q.isError ? (
          <p className="text-sm text-danger">{t("failed")}</p>
        ) : (
          <>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="imagery_cloud">{t("cloudLabel")}</FieldLabel>
              <Select value={String(q.data.max_cloud)} disabled={pending} onValueChange={(v) => save({ max_cloud: Number(v) })}>
                <SelectTrigger id="imagery_cloud" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLOUD.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t("cloudOption", { n })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="imagery_days">{t("daysLabel")}</FieldLabel>
              <Select value={String(q.data.recent_days)} disabled={pending} onValueChange={(v) => save({ recent_days: Number(v) })}>
                <SelectTrigger id="imagery_days" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAYS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t("daysOption", { n })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <p className="text-xs text-muted-foreground">{t("keyNote")}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
