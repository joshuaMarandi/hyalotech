"use client";

import { useState } from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { ClassifiedResults } from "@/components/soil/soil-values";
import { createClient } from "@/lib/supabase/client";

/** Dashboard card: level graphs (very low ... very high) for the latest approved soil samples the user can see. */
export function SoilLevelsCard() {
  const t = useTranslations();
  const format = useFormatter();
  const [picked, setPicked] = useState<string | null>(null);
  const samples = useQuery({
    queryKey: ["dashboard", "soil-levels"],
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("soil_samples_list")
        .select("id, sample_code, sampled_on, farm_name")
        .eq("status", "approved")
        .is("deleted_at", null)
        .order("status_changed_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data.filter((s): s is typeof s & { id: string } => Boolean(s.id));
    },
  });
  const list = samples.data ?? [];
  const current = picked ?? list[0]?.id ?? null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.soilLevels.title")}</CardTitle>
        <CardDescription>{t("dashboard.soilLevels.note")}</CardDescription>
        {list.length > 1 ? (
          <CardAction>
            <Select value={current ?? undefined} onValueChange={setPicked}>
              <SelectTrigger className="w-56" aria-label={t("dashboard.soilLevels.pick")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {list.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.sample_code}
                    {s.farm_name ? ` - ${s.farm_name}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {samples.isPending ? (
          <Skeleton className="h-48 w-full" />
        ) : samples.isError ? (
          <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{samples.error.message}</p>
        ) : !current ? (
          <EmptyState icon={FlaskConical} title={t("dashboard.soilLevels.empty")} className="border-0" />
        ) : (
          <>
            {list.find((s) => s.id === current) ? (
              <p className="text-xs text-muted-foreground">
                {t("dashboard.soilLevels.sampled", { date: format.dateTime(new Date(list.find((s) => s.id === current)!.sampled_on ?? ""), { dateStyle: "medium" }) })}{" "}
                <Link href="/soil/samples" className="text-brand-accent hover:underline">
                  {t("dashboard.soilLevels.open")}
                </Link>
              </p>
            ) : null}
            <ClassifiedResults sampleId={current} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
