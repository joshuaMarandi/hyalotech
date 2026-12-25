"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCounts } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";

const KEY = "security.idle_timeout";
const CHOICES = [0, 15, 30, 60, 120] as const;

/** Super Admin choice of how long the app may sit unused before signing people out. */
export function IdleSettings() {
  const t = useTranslations("settings");
  const router = useRouter();
  const counts = useCounts();
  const [pending, startTransition] = useTransition();
  const current = counts.idle_minutes ?? 0;

  const save = (minutes: number) =>
    startTransition(async () => {
      const { error } = await createClient().from("app_settings").upsert({ key: KEY, value: { minutes } });
      if (error) return void toast.error(error.message);
      toast.success(t("idleSaved"));
      // The shell reads the value once per page load.
      router.refresh();
    });

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{t("idleTitle")}</CardTitle>
        <CardDescription>{t("idleDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="idle_minutes">{t("idleLabel")}</FieldLabel>
          <Select value={String(current)} disabled={pending} onValueChange={(v) => save(Number(v))}>
            <SelectTrigger id="idle_minutes" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHOICES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n === 0 ? t("idleOff") : t("idleMinutes", { n })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </CardContent>
    </Card>
  );
}
