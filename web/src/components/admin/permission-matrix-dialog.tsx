"use client";

import { Fragment, useMemo, useState } from "react";
import { Lock, LockOpen, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSession } from "@/components/providers/session-provider";
import { permissionModules } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/client";
import { ACTIONS, SCOPES, type Action, type RoleKey, type Scope } from "@/lib/types";
import { cn } from "@/lib/utils";

export type RoleOption = { id: number; key: string; name: string };

type Cell = { permissionId: number; scope: Scope | null; adminEditable: boolean };
type Matrix = Record<string, Partial<Record<Action, Cell>>>;
/** Unsaved edits, keyed by module:action. */
type Overrides = Record<string, { scope?: Scope | null; adminEditable?: boolean }>;

const NONE = "none";

function cellKey(module: string, action: Action) {
  return `${module}:${action}`;
}

/**
 * Role permission matrix: one scope per module and action.
 * Super Admin also decides, per module row, whether Admin may change it.
 * The database (save_role_permissions) enforces the same rules.
 */
export function PermissionMatrixDialog({ role, onOpenChange }: { role: RoleOption | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const { role: myRole } = useSession();
  const isSuper = myRole === "super_admin";
  const target = role?.key as RoleKey | undefined;
  const readOnlyRole = target === "super_admin" || (!isSuper && target === "admin");
  const modules = useMemo(() => permissionModules(), []);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [saving, setSaving] = useState(false);

  const data = useQuery({
    queryKey: ["role-matrix", role?.id],
    enabled: Boolean(role),
    queryFn: async () => {
      const supabase = createClient();
      const [perms, rows] = await Promise.all([
        supabase.from("permissions").select("id, module, action").eq("submodule", ""),
        supabase.from("role_permissions").select("permission_id, scope, admin_editable").eq("role_id", role!.id),
      ]);
      if (perms.error) throw perms.error;
      if (rows.error) throw rows.error;
      const byPerm = new Map(rows.data.map((r) => [r.permission_id, r]));
      const matrix: Matrix = {};
      for (const p of perms.data) {
        const r = byPerm.get(p.id);
        matrix[p.module] ??= {};
        matrix[p.module][p.action as Action] = {
          permissionId: p.id,
          scope: target === "super_admin" ? "all" : ((r?.scope as Scope | null) ?? null),
          adminEditable: r?.admin_editable ?? false,
        };
      }
      return matrix;
    },
  });

  // Loaded matrix with the unsaved edits applied.
  const draft = useMemo<Matrix>(() => {
    const out: Matrix = {};
    for (const [module, actions] of Object.entries(data.data ?? {})) {
      out[module] = {};
      for (const action of ACTIONS) {
        const c = actions[action];
        if (c) out[module][action] = { ...c, ...overrides[cellKey(module, action)] };
      }
    }
    return out;
  }, [data.data, overrides]);

  const changes = useMemo(() => {
    const out: { permission_id: number; scope: Scope | null; admin_editable: boolean }[] = [];
    const base = data.data ?? {};
    for (const [module, actions] of Object.entries(draft))
      for (const action of ACTIONS) {
        const now = actions[action];
        const was = base[module]?.[action];
        if (now && (now.scope !== was?.scope || now.adminEditable !== was?.adminEditable))
          out.push({ permission_id: now.permissionId, scope: now.scope, admin_editable: now.adminEditable });
      }
    return out;
  }, [draft, data.data]);

  const setScope = (module: string, action: Action, scope: Scope | null) =>
    setOverrides((o) => ({ ...o, [cellKey(module, action)]: { ...o[cellKey(module, action)], scope } }));

  const setRowEditable = (module: string, adminEditable: boolean) =>
    setOverrides((o) => {
      const next = { ...o };
      for (const action of ACTIONS) next[cellKey(module, action)] = { ...o[cellKey(module, action)], adminEditable };
      return next;
    });

  const save = async () => {
    if (!role || !changes.length) return;
    setSaving(true);
    const { error } = await createClient().rpc("save_role_permissions", { p_role_id: role.id, p_items: changes });
    setSaving(false);
    if (error) return void toast.error(error.code === "42501" ? t("roles.notAllowed") : error.message);
    toast.success(t("roles.saved", { count: changes.length }));
    await queryClient.invalidateQueries({ queryKey: ["role-matrix", role.id] });
    await queryClient.invalidateQueries({ queryKey: ["role-summary"] });
    onOpenChange(false);
  };

  return (
    <Dialog open={Boolean(role)} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="shrink-0 border-b p-6 pb-4 pr-12">
          <DialogTitle>{t("roles.matrixTitle", { role: target ? t(`roles.${target}`) : "" })}</DialogTitle>
          <DialogDescription>{t("roles.matrixDescription")}</DialogDescription>
        </DialogHeader>
        {readOnlyRole ? (
          <Alert className="mx-6 mt-4 w-auto shrink-0">
            <Lock aria-hidden />
            <AlertDescription>{target === "super_admin" ? t("roles.superAdminFixed") : t("roles.adminFixed")}</AlertDescription>
          </Alert>
        ) : !isSuper ? (
          <Alert className="mx-6 mt-4 w-auto shrink-0">
            <TriangleAlert aria-hidden />
            <AlertDescription>{t("roles.adminLimited")}</AlertDescription>
          </Alert>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="p-4 sm:p-6">
            {data.isPending ? (
              <Skeleton className="h-96 w-full" />
            ) : data.isError ? (
              <Alert variant="destructive">
                <TriangleAlert aria-hidden />
                <AlertDescription>{t("table.loadError")}</AlertDescription>
              </Alert>
            ) : (
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-44 text-primary">{t("roles.module")}</TableHead>
                      {ACTIONS.map((a) => (
                        <TableHead key={a} className="text-primary">
                          {t(`roles.actions.${a}`)}
                        </TableHead>
                      ))}
                      {isSuper ? <TableHead className="w-24 text-primary">{t("roles.adminCanEdit")}</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {modules.map((m, i) => {
                      const row = draft[m.module] ?? {};
                      const rowEditable = Object.values(row).every((c) => c?.adminEditable);
                      const groupRow = m.group !== modules[i - 1]?.group;
                      return (
                        <Fragment key={m.module}>
                          {groupRow ? (
                            <TableRow className="bg-muted/50 hover:bg-muted/50">
                              <TableCell colSpan={ACTIONS.length + (isSuper ? 2 : 1)} className="py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                {t(`nav.groups.${m.group}`)}
                              </TableCell>
                            </TableRow>
                          ) : null}
                          <TableRow>
                            <TableCell className="font-medium">{t(`nav.${m.title}`)}</TableCell>
                            {ACTIONS.map((a) => {
                              const c = row[a];
                              if (!c) return <TableCell key={a} />;
                              const locked = readOnlyRole || (!isSuper && !c.adminEditable);
                              const changed = c.scope !== data.data?.[m.module]?.[a]?.scope;
                              return (
                                <TableCell key={a} className="p-1.5">
                                  <Select value={c.scope ?? NONE} onValueChange={(v) => setScope(m.module, a, v === NONE ? null : (v as Scope))} disabled={locked}>
                                    <SelectTrigger
                                      size="sm"
                                      aria-label={`${t(`nav.${m.title}`)}: ${t(`roles.actions.${a}`)}`}
                                      className={cn("w-full min-w-24", c.scope === null && "text-muted-foreground", changed && "border-brand-accent")}
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value={NONE}>{t("roles.scopes.none")}</SelectItem>
                                      {SCOPES.map((s) => (
                                        <SelectItem key={s} value={s}>
                                          {t(`roles.scopes.${s}`)}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </TableCell>
                              );
                            })}
                            {isSuper ? (
                              <TableCell className="p-1.5 text-center">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant={rowEditable ? "secondary" : "ghost"}
                                      size="icon-sm"
                                      disabled={readOnlyRole || target === "admin"}
                                      aria-pressed={rowEditable}
                                      aria-label={t("roles.toggleAdminEdit", { module: t(`nav.${m.title}`) })}
                                      onClick={() => setRowEditable(m.module, !rowEditable)}
                                    >
                                      {rowEditable ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>{rowEditable ? t("roles.adminMayEdit") : t("roles.adminMayNotEdit")}</TooltipContent>
                                </Tooltip>
                              </TableCell>
                            ) : null}
                          </TableRow>
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">{t("roles.scopeLegend")}</p>
          </div>
        </div>
        <DialogFooter className="m-0 shrink-0 flex-row items-center border-t bg-popover p-4">
          <span className="mr-auto text-sm text-muted-foreground">{t("roles.pendingChanges", { count: changes.length })}</span>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            {readOnlyRole ? t("common.close") : t("common.cancel")}
          </Button>
          {!readOnlyRole ? (
            <Button disabled={saving || changes.length === 0} onClick={() => void save()}>
              {saving ? <Spinner /> : null}
              {t("common.save")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
