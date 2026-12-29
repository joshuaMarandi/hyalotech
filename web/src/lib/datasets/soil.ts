import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type SampleListRow = Tables<"soil_samples_list">;
export type RecommendationListRow = Tables<"recommendations_list">;
export type ScanListRow = Tables<"pest_scans_list">;
export type CropRequirementRow = Tables<"crop_requirements_list">;
export type SoilReportListRow = Tables<"soil_reports_list">;
export type FertilizerProductRow = Tables<"fertilizer_products">;
export type PestLibraryRow = Tables<"pest_library">;
export type PesticideRow = Tables<"pesticides"> & { pesticide_targets: { library_id: string }[] };

const date = (v: string | null) => (v ? v.slice(0, 10) : "");

export const SAMPLE_STATUSES = ["collected", "dispatched", "received", "in_analysis", "results_uploaded", "verified", "approved"] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

/** Stages shown on the lab results screen. */
export const LAB_STAGES = ["dispatched", "received", "in_analysis", "results_uploaded", "verified"] as const;

export const samplesDataset: DatasetDef<SampleListRow> = {
  module: "soil_samples",
  table: "soil_samples_list",
  dateKey: "sampled_on",
  select: "*",
  search: ["sample_code", "farmer_name", "farmer_code", "farm_code", "lab_name"],
  filters: {
    status: (q, v) => q.eq("status", v),
    // Comma list of statuses, used by the lab and report screens.
    stage: (q, v) => q.or(v.split(",").map((s) => `status.eq.${s}`).join(",")),
    lab: (q, v) => q.eq("lab_id", Number(v)),
    region: (q, v) => q.eq("region_id", Number(v)),
    crop: (q, v) => q.eq("crop", v),
    farm: (q, v) => q.eq("farm_id", v),
    farmer: (q, v) => q.eq("farmer_id", v),
    from: (q, v) => q.gte("sampled_on", v),
    to: (q, v) => q.lte("sampled_on", v),
  },
  sortable: {
    sample_code: "sample_code",
    sampled_on: "sampled_on",
    farmer_name: "farmer_name",
    region_name: "region_name",
    lab_name: "lab_name",
    status: "status",
    status_changed_at: "status_changed_at",
    ph: "ph",
  },
  defaultSort: { id: "sampled_on", desc: true },
  softDelete: true,
  exportName: "soil-samples",
  exportColumns: [
    { header: "soil.fields.sampleId", value: (r) => r.sample_code },
    { header: "soil.fields.sampledOn", value: (r) => r.sampled_on },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "soil.fields.farmer", value: (r) => r.farmer_name },
    { header: "farms.fields.farmId", value: (r) => r.farm_code },
    { header: "soil.fields.crop", value: (r) => r.crop },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "soil.fields.depthCm", value: (r) => r.depth_cm },
    { header: "farms.fields.lat", value: (r) => r.lat },
    { header: "farms.fields.lng", value: (r) => r.lng },
    { header: "soil.fields.lab", value: (r) => r.lab_name },
    { header: "soil.fields.status", value: (r) => r.status },
    { header: "soil.fields.collectedBy", value: (r) => r.collected_by_name },
  ],
};

/** Same list for the lab screens, with the measured values. The sample list itself carries no test parameters. */
export const labResultsDataset: DatasetDef<SampleListRow> = {
  ...samplesDataset,
  module: "soil_results",
  exportName: "lab-results",
  exportColumns: [
    ...samplesDataset.exportColumns,
    { header: "soil.params.ph", value: (r) => r.ph },
    { header: "soil.params.organic_matter", value: (r) => r.organic_matter_pct },
    { header: "soil.params.nitrogen", value: (r) => r.nitrogen_pct },
    { header: "soil.params.phosphorus", value: (r) => r.phosphorus_mgkg },
    { header: "soil.params.potassium", value: (r) => r.potassium_cmolkg },
    { header: "soil.fields.analysedOn", value: (r) => r.analysed_on },
  ],
};

export const recommendationsDataset: DatasetDef<RecommendationListRow> = {
  module: "recommendations",
  table: "recommendations_list",
  dateKey: "created_at",
  select: "*",
  search: ["rec_code", "farmer_name", "farmer_code", "farm_code", "sample_code"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    farmer: (q, v) => q.eq("farmer_id", v),
    sample: (q, v) => q.eq("sample_id", v),
  },
  sortable: {
    rec_code: "rec_code",
    created_at: "created_at",
    farmer_name: "farmer_name",
    crop: "crop",
    planting_date: "planting_date",
    status: "status",
  },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "recommendations",
  exportColumns: [
    { header: "recs.fields.recId", value: (r) => r.rec_code },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "soil.fields.farmer", value: (r) => r.farmer_name },
    { header: "farms.fields.farmId", value: (r) => r.farm_code },
    { header: "soil.fields.sampleId", value: (r) => r.sample_code },
    { header: "soil.fields.crop", value: (r) => r.crop },
    { header: "recs.fields.areaHa", value: (r) => r.area_ha },
    { header: "recs.fields.plantingDate", value: (r) => r.planting_date },
    { header: "recs.fields.language", value: (r) => r.language },
    { header: "recs.fields.items", value: (r) => r.item_count },
    { header: "recs.fields.status", value: (r) => r.status },
    { header: "recs.fields.approvedBy", value: (r) => r.approved_by_name },
    { header: "recs.fields.approvedAt", value: (r) => date(r.approved_at) },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
  ],
};

export const SCAN_STATUSES = ["pending", "diagnosed", "needs_review", "confirmed", "corrected"] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];

export const scansDataset: DatasetDef<ScanListRow> = {
  module: "pest_scans",
  table: "pest_scans_list",
  dateKey: "created_at",
  select: "*",
  search: ["scan_code", "farmer_name", "farmer_code", "top_name_en", "top_name_sw", "final_name_en", "final_name_sw"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    farmer: (q, v) => q.eq("farmer_id", v),
  },
  sortable: {
    scan_code: "scan_code",
    created_at: "created_at",
    farmer_name: "farmer_name",
    confidence: "confidence",
    status: "status",
  },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "pest-scans",
  exportColumns: [
    { header: "scans.fields.scanId", value: (r) => r.scan_code },
    { header: "common.createdAt", value: (r) => date(r.created_at) },
    { header: "farmers.fields.farmerId", value: (r) => r.farmer_code },
    { header: "soil.fields.farmer", value: (r) => r.farmer_name },
    { header: "soil.fields.crop", value: (r) => r.crop },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "scans.fields.aiResult", value: (r) => r.top_name_en },
    { header: "scans.fields.confidence", value: (r) => r.confidence },
    { header: "scans.fields.finalDiagnosis", value: (r) => r.final_name_en },
    { header: "scans.fields.status", value: (r) => r.status },
    { header: "scans.fields.reviewedBy", value: (r) => r.reviewed_by_name },
    { header: "scans.fields.reviewNote", value: (r) => r.review_note },
  ],
};

export const soilReportsDataset: DatasetDef<SoilReportListRow> = {
  module: "soil_reports",
  table: "soil_reports_list",
  dateKey: "reported_on",
  select: "*",
  search: ["report_code", "sample_code", "farmer_name", "farmer_code", "farm_code", "field_name"],
  filters: {
    status: (q, v) => q.eq("status", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    crop: (q, v) => q.eq("crop", v),
  },
  softDelete: true,
  sortable: { report_code: "report_code", reported_on: "reported_on", farmer_name: "farmer_name", status: "status", created_at: "created_at" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "soil-reports",
  exportColumns: [
    { header: "soilReport.fields.code", value: (r) => r.report_code },
    { header: "soilReport.fields.sampleId", value: (r) => r.sample_code },
    { header: "soilReport.fields.farmer", value: (r) => r.farmer_name },
    { header: "soil.fields.farm", value: (r) => r.farm_code },
    { header: "soilReport.fields.fieldName", value: (r) => r.field_name },
    { header: "soilReport.fields.acres", value: (r) => r.acres },
    { header: "soilReport.fields.programme", value: (r) => r.programme_name },
    { header: "soilReport.fields.reported", value: (r) => r.reported_on },
    { header: "soilReport.fields.status", value: (r) => r.status },
  ],
};

export const cropRequirementsDataset: DatasetDef<CropRequirementRow> = {
  module: "crop_requirements",
  table: "crop_requirements_list",
  select: "*",
  search: ["crop", "crop_name_en", "parameter_code", "parameter_name_en", "parameter_name_sw", "notes", "yield_target_text", "duration_text"],
  filters: {
    crop: (q, v) => q.eq("crop", v),
    parameter: (q, v) => q.eq("parameter_code", v),
    review: (q, v) => q.eq("needs_review", v === "yes"),
  },
  sortable: { crop: "crop", parameter_code: "parameter_order", updated_at: "updated_at" },
  defaultSort: { id: "crop", desc: false },
  exportName: "crop-requirements",
  exportColumns: [
    { header: "soil.fields.crop", value: (r) => r.crop_name_en ?? r.crop },
    { header: "reqs.fields.parameter", value: (r) => r.parameter_name_en ?? r.parameter },
    { header: "soil.fields.category", value: (r) => r.parameter_category },
    { header: "reqs.fields.unit", value: (r) => r.unit },
    { header: "reqs.fields.min", value: (r) => r.optimal_min },
    { header: "reqs.fields.max", value: (r) => r.optimal_max },
    { header: "reqs.fields.notes", value: (r) => r.notes },
    { header: "reqs.targets.yieldColumn", value: (r) => r.yield_target },
    { header: "reqs.targets.unit", value: (r) => (r.yield_target === null ? null : `${r.yield_unit}/acre`) },
    { header: "reqs.targets.minDays", value: (r) => r.duration_min_days },
    { header: "reqs.targets.maxDays", value: (r) => r.duration_max_days },
  ],
};

export const productsDataset: DatasetDef<FertilizerProductRow> = {
  module: "crop_requirements",
  table: "fertilizer_products",
  select: "*",
  search: ["name", "brand", "notes"],
  filters: {
    kind: (q, v) => q.eq("kind", v),
    stage: (q, v) => q.eq("stage", v),
    active: (q, v) => q.eq("is_active", v === "yes"),
  },
  sortable: { name: "name", brand: "brand", kind: "kind", stage: "stage" },
  defaultSort: { id: "name", desc: false },
  softDelete: true,
  exportName: "fertilizer-products",
  exportColumns: [
    { header: "products.fields.name", value: (r) => r.name },
    { header: "products.fields.brand", value: (r) => r.brand },
    { header: "products.fields.kind", value: (r) => r.kind },
    { header: "products.fields.stage", value: (r) => r.stage },
    { header: "products.fields.composition", value: (r) => Object.entries((r.composition ?? {}) as Record<string, number>).map(([k, v]) => `${k} ${v}%`).join(", ") },
    { header: "products.fields.unit", value: (r) => r.unit },
    { header: "products.fields.packSize", value: (r) => r.pack_size },
    { header: "products.fields.foliarRate", value: (r) => r.foliar_rate_per_ha },
    { header: "products.fields.preferred", value: (r) => (r.is_preferred ? "yes" : "no") },
    { header: "products.fields.active", value: (r) => (r.is_active ? "yes" : "no") },
  ],
};

export const pestLibraryDataset: DatasetDef<PestLibraryRow> = {
  module: "pest_library",
  table: "pest_library",
  select: "*",
  search: ["code", "name_en", "name_sw", "scientific_name"],
  filters: {
    kind: (q, v) => q.eq("kind", v),
    crop: (q, v) => q.contains("crops", [v]),
    active: (q, v) => q.eq("is_active", v === "yes"),
  },
  sortable: { name_en: "name_en", name_sw: "name_sw", kind: "kind", updated_at: "updated_at" },
  defaultSort: { id: "name_en", desc: false },
  exportName: "pest-library",
  exportColumns: [
    { header: "library.fields.code", value: (r) => r.code },
    { header: "library.fields.kind", value: (r) => r.kind },
    { header: "library.fields.nameEn", value: (r) => r.name_en },
    { header: "library.fields.nameSw", value: (r) => r.name_sw },
    { header: "library.fields.scientificName", value: (r) => r.scientific_name },
    { header: "library.fields.crops", value: (r) => (r.crops ?? []).join(", ") },
    { header: "library.fields.symptomsEn", value: (r) => r.symptoms_en },
    { header: "library.fields.symptomsSw", value: (r) => r.symptoms_sw },
    { header: "library.fields.preventionEn", value: (r) => r.prevention_en },
    { header: "library.fields.preventionSw", value: (r) => r.prevention_sw },
    { header: "library.fields.controlEn", value: (r) => r.control_en },
    { header: "library.fields.controlSw", value: (r) => r.control_sw },
  ],
};

export const pesticidesDataset: DatasetDef<PesticideRow> = {
  module: "pesticides",
  table: "pesticides",
  select: "*, pesticide_targets(library_id)",
  search: ["name", "active_ingredient", "registration_no"],
  filters: {
    who: (q, v) => q.eq("who_class", v),
    active: (q, v) => q.eq("is_active", v === "yes"),
  },
  sortable: { name: "name", active_ingredient: "active_ingredient", phi_days: "phi_days", who_class: "who_class" },
  defaultSort: { id: "name", desc: false },
  exportName: "pesticides",
  exportColumns: [
    { header: "pesticides.fields.name", value: (r) => r.name },
    { header: "pesticides.fields.activeIngredient", value: (r) => r.active_ingredient },
    { header: "pesticides.fields.formulation", value: (r) => r.formulation },
    { header: "pesticides.fields.registrationNo", value: (r) => r.registration_no },
    { header: "pesticides.fields.rate", value: (r) => r.rate },
    { header: "pesticides.fields.phiDays", value: (r) => r.phi_days },
    { header: "pesticides.fields.reiHours", value: (r) => r.rei_hours },
    { header: "pesticides.fields.whoClass", value: (r) => r.who_class },
    { header: "pesticides.fields.targets", value: (r) => r.pesticide_targets?.length ?? 0 },
    { header: "pesticides.fields.active", value: (r) => (r.is_active ? "yes" : "no") },
  ],
};
