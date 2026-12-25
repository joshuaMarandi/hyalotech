"use client";

import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";

/** Marks a farmer as checked, so buyers see "Verified farmer" on their produce. Only people who may approve farmers can change it. */
export function VerifyFarmer({ farmerId }: { farmerId: string }) {
  const t = useTranslations("farmers.verification");
  const canApprove = useCan("farmers", "approve");
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const status = useQuery({
    queryKey: ["farmer-verified", farmerId],
    queryFn: async () => {
      const { data, error } = await createClient().from("farmers").select("verified_at").eq("id", farmerId).maybeSingle();
      if (error) throw error;
      return Boolean(data?.verified_at);
    },
  });
  const verified = status.data ?? false;

  function toggle() {
    start(async () => {
      const { error } = await createClient().rpc("set_farmer_verified", { p_farmer: farmerId, p_verified: !verified });
      if (error) {
        toast.error(t("failed"));
        return;
      }
      toast.success(verified ? t("removed") : t("done"));
      await queryClient.invalidateQueries({ queryKey: ["farmer-verified", farmerId] });
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {verified ? <StatusBadge tone="success">{t("verified")}</StatusBadge> : <StatusBadge tone="neutral">{t("notVerified")}</StatusBadge>}
      {canApprove && status.isSuccess ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={toggle}>
          <BadgeCheck aria-hidden />
          {verified ? t("remove") : t("verify")}
        </Button>
      ) : null}
    </div>
  );
}
