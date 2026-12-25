"use client";

import { createContext, useContext } from "react";
import { can } from "@/lib/permissions";
import type { ShellCounts } from "@/lib/auth";
import type { Action, PermissionMap, RoleKey } from "@/lib/types";

type SessionContextValue = {
  userId: string;
  role: RoleKey;
  regionId: number | null;
  permissions: PermissionMap;
  counts: ShellCounts;
  name: string;
  email: string;
  avatarUrl: string | null;
};

const SessionContext = createContext<SessionContextValue | null>(null);

/** Session, permissions and shell counts, loaded once by the app layout. */
export function SessionProvider({ value, children }: { value: SessionContextValue; children: React.ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The same provider under the name the layout guide uses. */
export const PermissionProvider = SessionProvider;

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** UI hint only: the database enforces the same rule with RLS. */
export function useCan(module: string, action: Action): boolean {
  return can(useSession().permissions, module, action);
}

export function useCounts(): ShellCounts {
  return useSession().counts;
}
