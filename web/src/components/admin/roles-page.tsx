"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { createClient } from "@/lib/supabase/client";
import type { RoleKey } from "@/lib/types";
import { PermissionMatrixDialog, type RoleOption } from "./permission-matrix-dialog";

/**
 * The ten system roles. A short fixed list, so it is a plain table without
 * paging (docs/decisions.md D-019); the matrix is where the work happens.
 */
export function RolesPage() {
  const t = useTranslations();
  const [open, setOpen] = useState<RoleOption | null>(null);

  const roles = useQuery({
    queryKey: ["role-summary"],
    queryFn: async () => {
      const supabase = createClient();
      const [r, rp, users] = await Promise.all([
        supabase.from("roles").select("id, key, name, sort_order").order("sort_order"),
        supabase.from("role_permissions").select("role_id, scope").not("scope", "is", null),
        supabase.from("users_list").select("role_id").is("deleted_at", null),
      ]);
      if (r.error) throw r.error;
      const granted = new Map<number, number>();
      for (const row of rp.data ?? []) granted.set(row.role_id, (granted.get(row.role_id) ?? 0) + 1);
      const counts = new Map<number, number>();
      for (const row of users.data ?? []) if (row.role_id !== null) counts.set(row.role_id, (counts.get(row.role_id) ?? 0) + 1);
      return r.data.map((role) => ({ ...role, granted: granted.get(role.id) ?? 0, users: counts.get(role.id) ?? 0 }));
    },
  });

  return (
    <>
      <PageHeader title={t("nav.rolesPermissions")} description={t("roles.description")} />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-primary">{t("roles.role")}</TableHead>
              <TableHead className="text-primary">{t("roles.users")}</TableHead>
              <TableHead className="text-primary">{t("roles.granted")}</TableHead>
              <TableHead className="w-48">
                <span className="sr-only">{t("common.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.isPending
              ? Array.from({ length: 6 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={4}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              : (roles.data ?? []).map((r) => (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                    <TableCell>
                      <div className="font-medium">{t(`roles.${r.key as RoleKey}`)}</div>
                      <div className="font-mono text-xs text-muted-foreground">{r.key}</div>
                    </TableCell>
                    <TableCell className="tabular-nums">{r.users}</TableCell>
                    <TableCell>
                      {r.key === "super_admin" ? (
                        <StatusBadge tone="info">{t("roles.fullAccess")}</StatusBadge>
                      ) : (
                        <span className="tabular-nums">{t("roles.grantedCount", { count: r.granted })}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(r);
                        }}
                      >
                        <KeyRound aria-hidden />
                        {t("roles.editPermissions")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
      <PermissionMatrixDialog key={open?.id ?? "none"} role={open} onOpenChange={(o) => !o && setOpen(null)} />
    </>
  );
}
