import type { Tables } from "@/lib/database.types";
import type { DatasetDef, ExportColumn } from "@/lib/list";
import {
  cropRequirementsDataset,
  pesticidesDataset,
  pestLibraryDataset,
  productsDataset,
  recommendationsDataset,
  samplesDataset,
  labResultsDataset,
  soilReportsDataset,
  scansDataset,
} from "./soil";
import { activitiesDataset, irrigationDataset } from "./farm-management";
import { dealerProductsDataset, dealersDataset, linkagesDataset, ordersDataset, pricesDataset, providersDataset } from "./marketplace";
import { learningDataset, newsDataset, savedReportsDataset, ticketsDataset, trainingsDataset } from "./knowledge";
import { buyersDataset, inquiriesDataset, listingsDataset, produceOrdersDataset, purchaseRequestsDataset, suppliersDataset } from "./produce";
import { demoPlotsDataset } from "./demo-plots";
import { expensesDataset, harvestsDataset, loansDataset, pnlDataset, salesDataset } from "./finance";
import { allQuestions, answerText, localized, parseDefinition, type Answers } from "@/lib/survey/logic";

// Row types come from the list views (generated types).
export type FarmerListRow = Tables<"farmers_list">;
export type FarmListRow = Tables<"farm_plots_list">;
export type UserListRow = Tables<"users_list">;
export type OfficerListRow = Tables<"field_officers_list">;
export type AuditListRow = Tables<"audit_logs_list">;
export type SurveyListRow = Tables<"surveys_list">;
export type AssignmentListRow = Tables<"survey_assignments_list">;
export type ResponseListRow = Tables<"survey_responses_list">;

const date = (v: string | null) => (v ? v.slice(0, 10) : "");

export const farmersDataset: DatasetDef<FarmerListRow> = {
  module: "farmers",
  table: "farmers_list",
  dateKey: "created_at",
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
  dateKey: "created_at",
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
  dateKey: "created_at",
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

export const surveysDataset: DatasetDef<SurveyListRow> = {
  module: "surveys",
  table: "surveys_list",
  select: "*",
  search: ["title", "title_sw", "description"],
  filters: {
    status: (q, v) => q.eq("status", v),
  },
  sortable: { title: "title", status: "status", response_count: "response_count", updated_at: "updated_at", created_at: "created_at" },
  defaultSort: { id: "updated_at", desc: true },
  softDelete: true,
  exportName: "surveys",
  exportColumns: [
    { header: "surveys.fields.title", value: (r) => r.title },
    { header: "surveys.fields.titleSw", value: (r) => r.title_sw },
    { header: "surveys.fields.status", value: (r) => r.status },
    { header: "surveys.fields.version", value: (r) => r.current_version },
    { header: "surveys.fields.questions", value: (r) => r.question_count },
    { header: "surveys.fields.responses", value: (r) => r.response_count },
    { header: "surveys.fields.openAssignments", value: (r) => r.open_assignments },
    { header: "surveys.fields.publishedAt", value: (r) => date(r.published_at) },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const assignmentsDataset: DatasetDef<AssignmentListRow> = {
  module: "survey_assignments",
  table: "survey_assignments_list",
  dateKey: "created_at",
  select: "*",
  search: ["survey_title", "officer_name", "farmer_name", "farmer_code"],
  filters: {
    survey: (q, v) => q.eq("survey_id", v),
    officer: (q, v) => q.eq("officer_id", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    status: (q, v) => q.eq("status", v),
    kind: (q, v) => q.eq("kind", v),
    overdue: (q, v) => q.eq("overdue", v === "yes"),
  },
  sortable: {
    due_on: "due_on",
    survey_title: "survey_title",
    officer_name: "officer_name",
    region_name: "region_name",
    status: "status",
    created_at: "created_at",
  },
  defaultSort: { id: "created_at", desc: true },
  exportName: "survey-assignments",
  exportColumns: [
    { header: "assignments.fields.kind", value: (r) => r.kind },
    { header: "assignments.fields.survey", value: (r) => r.survey_title },
    { header: "assignments.fields.officer", value: (r) => r.officer_name },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "assignments.fields.farmer", value: (r) => r.farmer_name },
    { header: "assignments.fields.dueOn", value: (r) => r.due_on },
    { header: "assignments.fields.target", value: (r) => r.target_count },
    { header: "assignments.fields.responses", value: (r) => r.response_count },
    { header: "assignments.fields.status", value: (r) => r.status },
    { header: "assignments.fields.notes", value: (r) => r.notes },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const responsesDataset: DatasetDef<ResponseListRow> = {
  module: "survey_responses",
  table: "survey_responses_list",
  dateKey: "submitted_at",
  select: "*",
  search: ["farmer_name", "farmer_code", "submitted_by_name", "survey_title"],
  filters: {
    survey: (q, v) => q.eq("survey_id", v),
    version: (q, v) => q.eq("version_id", v),
    status: (q, v) => q.eq("validation_status", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    assignment: (q, v) => q.eq("assignment_id", v),
    farmer: (q, v) => q.eq("farmer_id", v),
    from: (q, v) => q.gte("submitted_at", v),
    to: (q, v) => q.lte("submitted_at", `${v}T23:59:59.999Z`),
  },
  sortable: {
    submitted_at: "submitted_at",
    survey_title: "survey_title",
    farmer_name: "farmer_name",
    region_name: "region_name",
    submitted_by_name: "submitted_by_name",
    validation_status: "validation_status",
  },
  defaultSort: { id: "submitted_at", desc: true },
  softDelete: true,
  exportName: "survey-responses",
  exportColumns: [
    { header: "responses.fields.submittedAt", value: (r) => r.submitted_at },
    { header: "responses.fields.survey", value: (r) => r.survey_title },
    { header: "responses.fields.version", value: (r) => r.version },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "responses.fields.farmer", value: (r) => r.farmer_name },
    { header: "farms.fields.farmId", value: (r) => r.farm_code },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "responses.fields.submittedBy", value: (r) => r.submitted_by_name },
    { header: "responses.fields.status", value: (r) => r.validation_status },
    { header: "responses.fields.reviewNote", value: (r) => r.review_note },
    { header: "farms.fields.lat", value: (r) => r.lat },
    { header: "farms.fields.lng", value: (r) => r.lng },
  ],
  // One column per question when the export is limited to one survey; the
  // questions of every published version are merged in order of first use.
  extraExportColumns: async (db, state, ctx) => {
    if (!state.filters.survey) return [];
    const { data } = await db
      .from("survey_versions")
      .select("version, definition")
      .eq("survey_id", state.filters.survey)
      .not("published_at", "is", null)
      .order("version", { ascending: true });
    const seen = new Map<string, ReturnType<typeof allQuestions>[number]>();
    for (const v of (data ?? []) as { definition: unknown }[]) {
      for (const q of allQuestions(parseDefinition(v.definition))) seen.set(q.id, q);
    }
    const opts = { locale: ctx.locale, yes: ctx.translate("common.yes"), no: ctx.translate("common.no") };
    return [...seen.values()].map(
      (q): ExportColumn<ResponseListRow> => ({
        header: localized(q.label, q.label_sw, ctx.locale),
        rawHeader: true,
        value: (r) => answerText(q, (r.answers as Answers | null)?.[q.id], opts),
      }),
    );
  },
};

export * from "./soil";
export * from "./farm-management";
export * from "./finance";
export * from "./marketplace";
export * from "./knowledge";
export * from "./produce";
export * from "./demo-plots";

/** Datasets reachable through /api/v1/export/:dataset */
export const exportableDatasets = {
  farmers: farmersDataset,
  farms: farmsDataset,
  users: usersDataset,
  "field-officers": officersDataset,
  "audit-log": auditDataset,
  surveys: surveysDataset,
  "survey-assignments": assignmentsDataset,
  "survey-responses": responsesDataset,
  "soil-samples": samplesDataset,
  "lab-results": labResultsDataset,
  "soil-reports": soilReportsDataset,
  recommendations: recommendationsDataset,
  "pest-scans": scansDataset,
  "crop-requirements": cropRequirementsDataset,
  "fertilizer-products": productsDataset,
  "pest-library": pestLibraryDataset,
  pesticides: pesticidesDataset,
  "farm-activities": activitiesDataset,
  irrigation: irrigationDataset,
  expenses: expensesDataset,
  harvests: harvestsDataset,
  "harvest-sales": salesDataset,
  loans: loansDataset,
  "finance-pnl": pnlDataset,
  "price-references": pricesDataset,
  "agro-dealers": dealersDataset,
  "dealer-products": dealerProductsDataset,
  orders: ordersDataset,
  "financial-providers": providersDataset,
  "linkage-requests": linkagesDataset,
  trainings: trainingsDataset,
  "learning-resources": learningDataset,
  "support-tickets": ticketsDataset,
  news: newsDataset,
  "saved-reports": savedReportsDataset,
  buyers: buyersDataset,
  "produce-listings": listingsDataset,
  "demo-plots": demoPlotsDataset,
  "produce-inquiries": inquiriesDataset,
  "produce-orders": produceOrdersDataset,
  "purchase-requests": purchaseRequestsDataset,
  suppliers: suppliersDataset,
} as const satisfies Record<string, DatasetDef<never>>;

export type ExportableDataset = keyof typeof exportableDatasets;
