"use client";

import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";

const IGNORED = new Set(["updated_at", "created_at", "boundary_area_ha"]);

export const actionTone: Record<string, StatusTone> = {
  INSERT: "success",
  UPDATE: "info",
  DELETE: "danger",
  APPROVE: "success",
  REJECT: "danger",
};

export function formatValue(v: Json | undefined): string {
  if (v === null || v === undefined || v === "") return "-";
  if (typeof v === "object") return Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : JSON.stringify(v);
  return String(v);
}

/** Fields that differ between old and new row images. */
export function changedFields(oldData: Json | null, newData: Json | null): { field: string; from: string; to: string }[] {
  const o = (oldData && typeof oldData === "object" && !Array.isArray(oldData) ? oldData : {}) as Record<string, Json | undefined>;
  const n = (newData && typeof newData === "object" && !Array.isArray(newData) ? newData : {}) as Record<string, Json | undefined>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => !IGNORED.has(k));
  return keys
    .filter((k) => JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null))
    .map((k) => ({ field: k, from: formatValue(o[k]), to: formatValue(n[k]) }));
}

/** Change history of one record from the audit log (needs audit_log.view). */
export function RecordHistory({ table, recordId }: { table: string; recordId: string }) {
  const t = useTranslations("audit");
  const format = useFormatter();
  const allowed = useCan("audit_log", "view");
  const history = useQuery({
    queryKey: ["history", table, recordId],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("audit_logs_list")
        .select("id, action, actor_name, created_at, old_data, new_data")
        .eq("table_name", table)
        .eq("record_id", recordId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  if (!allowed) return <EmptyState icon={History} title={t("noAccess")} className="border-0" />;
  if (history.isPending) return <Skeleton className="h-24 w-full" />;
  if (!history.data?.length) return <EmptyState icon={History} title={t("empty")} className="border-0" />;

  return (
    <ol className="space-y-3">
      {history.data.map((h) => {
        const changes = h.action === "INSERT" ? [] : changedFields(h.old_data, h.new_data);
        return (
          <li key={h.id} className="rounded-lg border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge tone={actionTone[h.action ?? ""] ?? "neutral"}>{t(`actions.${h.action ?? "UPDATE"}` as never)}</StatusBadge>
                <span className="font-medium">{h.actor_name ?? t("system")}</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {h.created_at ? format.dateTime(new Date(h.created_at), { dateStyle: "medium", timeStyle: "short" }) : ""}
              </span>
            </div>
            {changes.length ? (
              <dl className="mt-2 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-1 text-xs">
                {changes.map((c) => (
                  <div key={c.field} className="contents">
                    <dt className="font-mono text-muted-foreground">{c.field}</dt>
                    <dd className="break-all">
                      <span className="text-muted-foreground line-through">{c.from}</span> {c.to}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
