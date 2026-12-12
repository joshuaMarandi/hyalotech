"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LIVE_WALKS_KEY, useLiveWalksEnabled } from "@/components/map/use-live-walks";
import { createClient } from "@/lib/supabase/client";

/**
 * Super Admin switch for sharing boundary walks live with the office
 * (docs/decisions.md D-043). Off by default.
 */
export function LiveWalksSettings() {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const current = useLiveWalksEnabled();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<boolean | null>(null);

  const save = (enabled: boolean) =>
    startTransition(async () => {
      const { error } = await createClient().from("app_settings").upsert({ key: LIVE_WALKS_KEY, value: { enabled } });
      if (error) return void toast.error(error.message);
      toast.success(t(enabled ? "liveWalksSavedOn" : "liveWalksSavedOff"));
      setConfirming(null);
      await queryClient.invalidateQueries({ queryKey: ["app-setting", LIVE_WALKS_KEY] });
    });

  const on = current.data === true;

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t("liveWalksTitle")}</CardTitle>
          {current.data !== undefined ? <Badge variant={on ? "default" : "secondary"}>{t(on ? "liveWalksStateOn" : "liveWalksStateOff")}</Badge> : null}
        </div>
        <CardDescription>{t("liveWalksDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {current.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="lw_enabled">{t("liveWalksSwitch")}</FieldLabel>
              <FieldDescription>{t("liveWalksPrivacy")}</FieldDescription>
            </FieldContent>
            <Switch id="lw_enabled" checked={on} disabled={pending} onCheckedChange={(v) => setConfirming(v)} />
          </Field>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t(confirming ? "liveWalksConfirmOnTitle" : "liveWalksConfirmOffTitle")}
        description={t(confirming ? "liveWalksConfirmOnText" : "liveWalksConfirmOffText")}
        confirmLabel={t(confirming ? "liveWalksTurnOn" : "liveWalksTurnOff")}
        pending={pending}
        onConfirm={() => confirming !== null && save(confirming)}
      />
    </Card>
  );
}
