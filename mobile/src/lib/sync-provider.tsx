import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { outboxCounts, useLocal } from "./repo";
import { useSession } from "./session";
import { lastSyncAt, runSync, SyncError } from "./sync";
import { statusKey } from "./sync-engine";

type SyncState = {
  online: boolean;
  syncing: boolean;
  pending: number;
  rejected: number;
  uploads: number;
  lastSync: string | null;
  lastError: SyncError["kind"] | null;
  status: ReturnType<typeof statusKey>;
  syncNow: () => Promise<void>;
};

const SyncContext = createContext<SyncState | null>(null);

/** Syncs automatically: on reconnect, on returning to the app, after local saves and every 5 minutes. */
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { session, signOut } = useSession();
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState<SyncError["kind"] | null>(null);
  const counts = useLocal(outboxCounts);
  const lastSync = useLocal(lastSyncAt);
  const signedIn = Boolean(session);
  const onlineRef = useRef(online);

  useEffect(() => {
    onlineRef.current = online;
  }, [online]);

  const syncNow = useCallback(async () => {
    if (!signedIn) return;
    setSyncing(true);
    try {
      await runSync();
      setLastError(null);
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : "server";
      setLastError(kind);
      if (kind === "offline") setOnline(false);
      if (kind === "auth") await signOut();
    } finally {
      setSyncing(false);
    }
  }, [signedIn, signOut]);

  // Connectivity
  useEffect(() => {
    void Network.getNetworkStateAsync().then((s) => setOnline(Boolean(s.isConnected && s.isInternetReachable !== false)));
    const sub = Network.addNetworkStateListener((s) => {
      const now = Boolean(s.isConnected && s.isInternetReachable !== false);
      const wasOffline = !onlineRef.current;
      setOnline(now);
      if (now && wasOffline) void syncNow();
    });
    return () => sub.remove();
  }, [syncNow]);

  // First sync after sign-in, on foreground, and periodically.
  useEffect(() => {
    if (!signedIn) return;
    void syncNow();
    const appSub = AppState.addEventListener("change", (s) => s === "active" && void syncNow());
    const timer = setInterval(() => onlineRef.current && void syncNow(), 5 * 60_000);
    return () => {
      appSub.remove();
      clearInterval(timer);
    };
  }, [signedIn, syncNow]);

  // Shortly after something was saved locally.
  const queued = counts.pending + counts.uploads;
  useEffect(() => {
    if (!signedIn || !online || queued === 0) return;
    const t = setTimeout(() => void syncNow(), 3000);
    return () => clearTimeout(t);
  }, [queued, online, signedIn, syncNow]);

  const value = useMemo<SyncState>(
    () => ({
      online,
      syncing,
      pending: counts.pending,
      rejected: counts.rejected,
      uploads: counts.uploads,
      lastSync,
      lastError,
      status: statusKey({ online, syncing, pending: counts.pending + counts.uploads, rejected: counts.rejected }),
      syncNow,
    }),
    [online, syncing, counts, lastSync, lastError, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncState {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error("useSync outside SyncProvider");
  return ctx;
}
