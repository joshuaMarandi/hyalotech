import { AppState } from "react-native";
import { createClient } from "@supabase/supabase-js";
import Storage from "expo-sqlite/kv-store";
import { env } from "./env";

/**
 * Supabase client for sign-in, storage uploads and the session token used by
 * /api/v1/sync. The session is kept in the app's private SQLite key-value
 * store so the officer stays signed in while offline.
 */
export const supabase = createClient(env.supabaseUrl || "http://localhost", env.supabaseAnonKey || "missing", {
  auth: {
    storage: Storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh tokens only while the app is in the foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
