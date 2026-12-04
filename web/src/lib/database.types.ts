// Database types for the Phase 1 schema (supabase/migrations 0001-0005).
// Regenerate from the live database once it is connected:
//   npx supabase gen types typescript --db-url "$DATABASE_URL" --schema public > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type RoleRow = Timestamps & {
  id: number;
  key: RoleKey;
  name: string;
  description: string | null;
  is_system: boolean;
  sort_order: number;
};

export type ProfileRow = Timestamps & {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role_id: number;
  region_id: number | null;
  language: "en" | "sw";
  avatar_path: string | null;
  notification_prefs: NotificationPrefs;
  is_active: boolean;
  last_seen_at: string | null;
  created_by: string | null;
  deleted_at: string | null;
};

export type RegionRow = Timestamps & { id: number; code: string; name: string };
export type DistrictRow = Timestamps & { id: number; region_id: number; name: string };

export type NotificationPrefs = { email: boolean; in_app: boolean; sms: boolean };

export type RoleKey =
  | "super_admin"
  | "admin"
  | "agronomist"
  | "lab_technician"
  | "field_officer"
  | "farmer"
  | "agro_dealer"
  | "service_provider"
  | "financial_provider"
  | "management_viewer";

type Table<Row, Insert, Update> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      roles: Table<RoleRow, Pick<RoleRow, "key" | "name"> & Partial<RoleRow>, Partial<RoleRow>>;
      profiles: Table<
        ProfileRow,
        Pick<ProfileRow, "id" | "role_id"> & Partial<ProfileRow>,
        Partial<Pick<ProfileRow, "full_name" | "phone" | "language" | "avatar_path" | "notification_prefs" | "last_seen_at" | "region_id">>
      >;
      regions: Table<RegionRow, Pick<RegionRow, "code" | "name">, Partial<RegionRow>>;
      districts: Table<DistrictRow, Pick<DistrictRow, "region_id" | "name">, Partial<DistrictRow>>;
    };
    Views: Record<never, never>;
    Functions: {
      current_role_key: { Args: Record<never, never>; Returns: string | null };
      is_admin: { Args: Record<never, never>; Returns: boolean };
      is_super_admin: { Args: Record<never, never>; Returns: boolean };
      my_sessions: {
        Args: Record<never, never>;
        Returns: { id: string; created_at: string; updated_at: string | null; user_agent: string | null; ip: string | null }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
