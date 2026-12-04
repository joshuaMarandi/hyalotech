import type { Action, PermissionMap, Scope } from "@/lib/types";

export function can(perms: PermissionMap, module: string, action: Action): boolean {
  return Boolean(perms[module]?.[action]);
}

export function scopeOf(perms: PermissionMap, module: string, action: Action): Scope | undefined {
  return perms[module]?.[action];
}

const rank: Record<Scope, number> = { own: 1, assigned: 2, region: 3, all: 4 };

export function toPermissionMap(rows: { module: string | null; submodule: string | null; action: string | null; scope: string | null }[]): PermissionMap {
  const map: PermissionMap = {};
  for (const r of rows) {
    if (!r.module || !r.action || !r.scope || r.submodule) continue;
    const action = r.action as Action;
    const scope = r.scope as Scope;
    const entry = (map[r.module] ??= {});
    const current = entry[action];
    if (!current || rank[scope] > rank[current]) entry[action] = scope;
  }
  return map;
}
