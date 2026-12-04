import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

// Row types come from the list views (generated types).
export type FarmerListRow = Tables<"farmers_list">;
export type FarmListRow = Tables<"farm_plots_list">;
export type UserListRow = Tables<"users_list">;
export type OfficerListRow = Tables<"field_officers_list">;
export type AuditListRow = Tables<"audit_logs_list">;

const date = (v: string | null) => (v ? v.slice(0, 10) : "");

export const farmersDataset: DatasetDef<FarmerListRow> = {
  module: "farmers",
  table: "farmers_list",
  select: "*",
  search: ["full_name", "farmer_code", "phone", "village_name"],
  filters: {
    region: (q, v) => q.eq("region_id", Number(v)),
    district: (q, v) => q.eq("district_id", Number(v)),
    crop: (q, v) => q.contains("crops", [v]),
    officer: (q, v) => q.contains("officer_ids", [v]),
    status: (q, v) => q.eq("status", v),
    gender: (q, v) => q.eq("gender", v),
  },
  sortable: {
    farmer_code: "farmer_code",
    full_name: "full_name",
    region_name: "region_name",
    farm_count: "farm_count",
    created_at: "created_at",
  },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "farmers",
  exportColumns: [
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "farmers.fields.fullName", value: (r) => r.full_name },
    { header: "farmers.fields.gender", value: (r) => r.gender },
    { header: "farmers.fields.birthYear", value: (r) => r.birth_year },
    { header: "farmers.fields.phone", value: (r) => r.phone },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "geo.district", value: (r) => r.district_name },
    { header: "geo.ward", value: (r) => r.ward_name },
    { header: "geo.village", value: (r) => r.village_name },
    { header: "farmers.fields.crops", value: (r) => (r.crops ?? []).join(", ") },
    { header: "farmers.fields.language", value: (r) => r.language },
    { header: "farmers.fields.farms", value: (r) => r.farm_count },
    { header: "farmers.fields.totalHa", value: (r) => r.total_ha },
    { header: "farmers.fields.officer", value: (r) => r.officer_names },
    { header: "farmers.fields.status", value: (r) => r.status },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const farmsDataset: DatasetDef<FarmListRow> = {
  module: "farms",
  table: "farm_plots_list",
  select: "*",
  search: ["farm_code", "name", "farmer_name", "farmer_code", "village_name"],
  filters: {
    region: (q, v) => q.eq("region_id", Number(v)),
    district: (q, v) => q.eq("district_id", Number(v)),
    crop: (q, v) => q.eq("crop", v),
    officer: (q, v) => q.contains("officer_ids", [v]),
    farmer: (q, v) => q.eq("farmer_id", v),
    ownership: (q, v) => q.eq("ownership", v),
    boundary: (q, v) => (v === "yes" ? q.not("boundary", "is", null) : q.is("boundary", null)),
  },
  sortable: {
    farm_code: "farm_code",
    farmer_name: "farmer_name",
    crop: "crop",
    size_ha: "size_ha",
    region_name: "region_name",
    created_at: "created_at",
  },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "farms",
  exportColumns: [
    { header: "farms.fields.farmId", value: (r) => r.farm_code },
    { header: "farms.fields.name", value: (r) => r.name },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "farms.fields.farmer", value: (r) => r.farmer_name },
    { header: "farms.fields.crop", value: (r) => r.crop_name_en },
    { header: "farms.fields.sizeHa", value: (r) => r.size_ha },
    { header: "farms.fields.mappedHa", value: (r) => r.boundary_area_ha },
    { header: "farms.fields.lat", value: (r) => r.lat },
    { header: "farms.fields.lng", value: (r) => r.lng },
    { header: "farms.fields.ownership", value: (r) => r.ownership },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "geo.district", value: (r) => r.district_name },
    { header: "geo.ward", value: (r) => r.ward_name },
    { header: "geo.village", value: (r) => r.village_name },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const usersDataset: DatasetDef<UserListRow> = {
  module: "users",
  table: "users_list",
  select: "*",
  search: ["full_name", "email", "phone"],
  filters: {
    role: (q, v) => q.eq("role_key", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    active: (q, v) => q.eq("is_active", v === "yes"),
  },
  sortable: { full_name: "full_name", email: "email", role_name: "role_name", region_name: "region_name", created_at: "created_at" },
  defaultSort: { id: "full_name", desc: false },
  exportName: "users",
  exportColumns: [
    { header: "users.fields.fullName", value: (r) => r.full_name },
    { header: "users.fields.email", value: (r) => r.email },
    { header: "users.fields.phone", value: (r) => r.phone },
    { header: "users.fields.role", value: (r) => r.role_name },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "users.fields.status", value: (r) => (r.is_active ? "active" : "inactive") },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const officersDataset: DatasetDef<OfficerListRow> = {
  module: "field_officers",
  table: "field_officers_list",
  select: "*",
  search: ["full_name", "email", "phone", "employee_no"],
  filters: {
    region: (q, v) => q.eq("region_id", Number(v)),
    active: (q, v) => q.eq("is_active", v === "yes"),
  },
  sortable: { full_name: "full_name", employee_no: "employee_no", region_name: "region_name", farmer_count: "farmer_count" },
  defaultSort: { id: "full_name", desc: false },
  exportName: "field-officers",
  exportColumns: [
    { header: "officers.fields.employeeNo", value: (r) => r.employee_no },
    { header: "users.fields.fullName", value: (r) => r.full_name },
    { header: "users.fields.email", value: (r) => r.email },
    { header: "users.fields.phone", value: (r) => r.phone },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "geo.district", value: (r) => r.district_name },
    { header: "officers.fields.farmers", value: (r) => r.farmer_count },
    { header: "users.fields.status", value: (r) => (r.is_active ? "active" : "inactive") },
  ],
};

export const auditDataset: DatasetDef<AuditListRow> = {
  module: "audit_log",
  table: "audit_logs_list",
  select: "*",
  search: ["record_id", "actor_name", "table_name"],
  filters: {
    table: (q, v) => q.eq("table_name", v),
    action: (q, v) => q.eq("action", v),
    from: (q, v) => q.gte("created_at", v),
    to: (q, v) => q.lte("created_at", `${v}T23:59:59.999Z`),
  },
  sortable: { created_at: "created_at", table_name: "table_name", action: "action", actor_name: "actor_name" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "audit-log",
  exportColumns: [
    { header: "audit.fields.when", value: (r) => r.created_at },
    { header: "audit.fields.actor", value: (r) => r.actor_name },
    { header: "audit.fields.action", value: (r) => r.action },
    { header: "audit.fields.table", value: (r) => r.table_name },
    { header: "audit.fields.record", value: (r) => r.record_id },
    { header: "audit.fields.changes", value: (r) => JSON.stringify({ old: r.old_data, new: r.new_data }) },
  ],
};

/** Datasets reachable through /api/v1/export/:dataset */
export const exportableDatasets = {
  farmers: farmersDataset,
  farms: farmsDataset,
  users: usersDataset,
  "field-officers": officersDataset,
  "audit-log": auditDataset,
} as const satisfies Record<string, DatasetDef<never>>;

export type ExportableDataset = keyof typeof exportableDatasets;
