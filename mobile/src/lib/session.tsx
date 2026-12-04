import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getMeta, migrate, setMeta, wipeLocalData } from "./db";
import { env } from "./env";
import { emitChange, outboxCounts } from "./repo";
import { supabase } from "./supabase";

export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role_key: string | null;
  role_name: string | null;
  region_id: number | null;
  region_name: string | null;
  language: string | null;
};

type Scope = "own" | "assigned" | "region" | "all";
export type Permissions = Record<string, Partial<Record<"view" | "create" | "edit" | "delete" | "approve" | "export", Scope>>>;

type SessionState = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  permissions: Permissions;
  can: (module: string, action: "view" | "create" | "edit" | "delete" | "approve" | "export") => boolean;
  signIn: (email: string, password: string) => Promise<{ error: "invalid" | "offline" | "inactive" | null }>;
  /** Signs out; local data is kept for the same user unless wipe is set. */
  signOut: (opts?: { wipe?: boolean }) => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

const cachedProfile = () => {
  const raw = getMeta("me");
  return raw ? (JSON.parse(raw) as { profile: Profile; permissions: Permissions }) : null;
};

export function SessionProvider({ children }: { children: React.ReactNode }) {
  migrate();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState(cachedProfile);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session || !env.apiUrl) return;
    try {
      const res = await fetch(`${env.apiUrl}/api/v1/me`, { headers: { authorization: `Bearer ${data.session.access_token}` } });
      if (!res.ok) return;
      const json = (await res.json()) as { data: { profile: Profile; permissions: Permissions } };
      setMeta("me", JSON.stringify(json.data));
      setMe(json.data);
    } catch {
      // Offline: keep the cached profile.
    }
  }, []);

  useEffect(() => {
    // The stored session works offline; it is refreshed when the network returns.
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
      if (data.session) void refreshProfile();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [refreshProfile]);

  const signIn = useCallback<SessionState["signIn"]>(
    async (email, password) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session) {
        if (error && /fetch|network/i.test(error.message)) return { error: "offline" };
        return { error: "invalid" };
      }
      // Another person's records never stay on a shared phone.
      const previous = getMeta("user_id");
      if (previous && previous !== data.session.user.id) wipeLocalData();
      setMeta("user_id", data.session.user.id);
      setSession(data.session);
      await refreshProfile();
      const profile = cachedProfile()?.profile;
      if (profile === null) {
        await supabase.auth.signOut();
        return { error: "inactive" };
      }
      emitChange();
      return { error: null };
    },
    [refreshProfile],
  );

  const signOut = useCallback<SessionState["signOut"]>(async (opts) => {
    await supabase.auth.signOut({ scope: "local" });
    if (opts?.wipe) {
      wipeLocalData();
      setMe(null);
    }
    setSession(null);
    emitChange();
  }, []);

  const value = useMemo<SessionState>(() => {
    const permissions = me?.permissions ?? {};
    return {
      ready,
      session,
      profile: me?.profile ?? null,
      permissions,
      can: (module, action) => Boolean(permissions[module]?.[action]),
      signIn,
      signOut,
      refreshProfile,
    };
  }, [ready, session, me, signIn, signOut, refreshProfile]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

/** Unsynced work that signing out with wipe would lose. */
export function unsyncedCount(): number {
  const c = outboxCounts();
  return c.pending + c.rejected + c.uploads;
}
