import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type ActivityListRow = Tables<"farm_activities_list">;

/** Farm activity log (FR-FIN-01, FR-FIN-02). */
export const activitiesDataset: DatasetDef<ActivityListRow> = {
  module: "farm_activities",
  table: "farm_activities_list",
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
