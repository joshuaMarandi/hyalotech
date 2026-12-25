import type { Tables } from "@/lib/database.types";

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
  | "management_viewer"
  | "buyer"
  | "aggregator"
  | "distributor";

export const ROLE_KEYS: RoleKey[] = [
  "super_admin",
  "admin",
  "agronomist",
  "lab_technician",
  "field_officer",
  "farmer",
  "agro_dealer",
  "service_provider",
  "financial_provider",
  "management_viewer",
  "buyer",
  "aggregator",
  "distributor",
];

/** Buyer accounts use the buyer portal and its own menu. */
export const BUYER_ROLES: RoleKey[] = ["buyer", "aggregator", "distributor"];
export const isBuyerRole = (role: RoleKey | string | null | undefined) => BUYER_ROLES.includes(role as RoleKey);

export type NotificationPrefs = { email: boolean; in_app: boolean; sms: boolean };

export type ProfileRow = Omit<Tables<"profiles">, "notification_prefs" | "language"> & {
  notification_prefs: NotificationPrefs;
  language: "en" | "sw";
};

export const ACTIONS = ["view", "create", "edit", "delete", "approve", "export"] as const;
export type Action = (typeof ACTIONS)[number];

export const SCOPES = ["own", "assigned", "region", "all"] as const;
export type Scope = (typeof SCOPES)[number];

/** module -> action -> widest scope. Missing entry means no access. */
export type PermissionMap = Record<string, Partial<Record<Action, Scope>>>;

export type GeoJsonPolygon = { type: "Polygon"; coordinates: number[][][] };
