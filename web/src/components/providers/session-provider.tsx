"use client";

import { createContext, useContext } from "react";
import { can } from "@/lib/permissions";
import type { Action, PermissionMap, RoleKey } from "@/lib/types";

type SessionContextValue = {
  userId: string;
  role: RoleKey;
  regionId: number | null;
  permissions: PermissionMap;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ value, children }: { value: SessionContextValue; children: React.ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** UI hint only: the database enforces the same rule with RLS. */
export function useCan(module: string, action: Action): boolean {
  return can(useSession().permissions, module, action);
}
