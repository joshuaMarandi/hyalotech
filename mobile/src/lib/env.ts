/** Public build-time configuration (EXPO_PUBLIC_*). No secrets live in the app. */
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, ""),
};

export const envReady = Boolean(env.supabaseUrl && env.supabaseAnonKey && env.apiUrl);
