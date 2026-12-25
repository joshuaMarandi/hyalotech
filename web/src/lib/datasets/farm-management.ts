import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type ActivityListRow = Tables<"farm_activities_list">;

/** Farm activity log (FR-FIN-01, FR-FIN-02). */
export const activitiesDataset: DatasetDef<ActivityListRow> = {
  module: "farm_activities",
  table: "farm_activities_list",
  dateKey: "done_on",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "farm_name", "product", "notes", "rec_code"],
  filters: {
    type: (q, v) => q.eq("activity_type", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    crop: (q, v) => q.eq("crop", v),
    farm: (q, v) => q.eq("farm_id", v),
    farmer: (q, v) => q.eq("farmer_id", v),
    plan: (q, v) => (v === "yes" ? q.not("recommendation_id", "is", null) : q.is("recommendation_id", null)),
    from: (q, v) => q.gte("done_on", v),
    to: (q, v) => q.lte("done_on", v),
  },
  sortable: {
    done_on: "done_on",
    activity_type: "activity_type",
    farmer_name: "farmer_name",
    farm_code: "farm_code",
    region_name: "region_name",
    created_at: "created_at",
  },
  defaultSort: { id: "done_on", desc: true },
  softDelete: true,
  exportName: "farm-activities",
  exportColumns: [
    { header: "activities.fields.doneOn", value: (r) => r.done_on },
    { header: "activities.fields.type", value: (r) => r.activity_type },
    { header: "activities.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "activities.fields.farmer", value: (r) => r.farmer_name },
    { header: "activities.fields.farm", value: (r) => r.farm_code },
    { header: "activities.fields.region", value: (r) => r.region_name },
    { header: "activities.fields.crop", value: (r) => r.crop },
    { header: "activities.fields.product", value: (r) => r.product },
    { header: "activities.fields.quantity", value: (r) => r.quantity },
    { header: "activities.fields.unit", value: (r) => r.unit },
    { header: "activities.fields.area", value: (r) => r.area_ha },
    { header: "activities.fields.labourDays", value: (r) => r.labour_days },
    { header: "activities.fields.plan", value: (r) => r.rec_code },
    { header: "activities.fields.task", value: (r) => r.calendar_activity },
    { header: "activities.fields.photos", value: (r) => r.photo_count },
    { header: "activities.fields.notes", value: (r) => r.notes },
  ],
};

export type IrrigationListRow = Tables<"irrigation_schedules_list">;

/** Irrigation schedules (FR-FIN-03). Service providers see the ones given to them. */
export const irrigationDataset: DatasetDef<IrrigationListRow> = {
  module: "irrigation",
  table: "irrigation_schedules_list",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "farm_name", "provider_name", "village_name", "notes"],
  filters: {
    status: (q, v) => q.eq("status", v),
    due: (q, v) => q.eq("due_state", v),
    method: (q, v) => q.eq("method", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    provider: (q, v) => (v === "none" ? q.is("provider_id", null) : q.eq("provider_id", v)),
    farm: (q, v) => q.eq("farm_id", v),
    farmer: (q, v) => q.eq("farmer_id", v),
  },
  sortable: {
    next_due_on: "next_due_on",
    farmer_name: "farmer_name",
    farm_code: "farm_code",
    provider_name: "provider_name",
    status: "status",
    last_done_on: "last_done_on",
    created_at: "created_at",
  },
  defaultSort: { id: "next_due_on", desc: false },
  softDelete: true,
  exportName: "irrigation",
  exportColumns: [
    { header: "irrigation.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "irrigation.fields.farmer", value: (r) => r.farmer_name },
    { header: "irrigation.fields.farm", value: (r) => r.farm_code },
    { header: "irrigation.fields.village", value: (r) => r.village_name },
    { header: "irrigation.fields.region", value: (r) => r.region_name },
    { header: "irrigation.fields.crop", value: (r) => r.crop },
    { header: "irrigation.fields.method", value: (r) => r.method },
    { header: "irrigation.fields.source", value: (r) => r.water_source },
    { header: "irrigation.fields.everyDays", value: (r) => r.every_days },
    { header: "irrigation.fields.duration", value: (r) => r.duration_minutes },
    { header: "irrigation.fields.volume", value: (r) => r.volume_litres },
    { header: "irrigation.fields.startsOn", value: (r) => r.starts_on },
    { header: "irrigation.fields.endsOn", value: (r) => r.ends_on },
    { header: "irrigation.fields.lastDone", value: (r) => r.last_done_on },
    { header: "irrigation.fields.nextDue", value: (r) => r.next_due_on },
    { header: "irrigation.fields.status", value: (r) => r.status },
    { header: "irrigation.fields.provider", value: (r) => r.provider_name },
    { header: "irrigation.fields.runs", value: (r) => r.run_count },
    { header: "irrigation.fields.notes", value: (r) => r.notes },
  ],
};
