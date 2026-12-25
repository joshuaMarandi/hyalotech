import type { DatasetDef } from "@/lib/list";
import type { Tables } from "@/lib/database.types";

export type DemoPlotRow = Tables<"demo_plots_list">;

/** Demo plots (Part 9): company demonstration plots, from registration to closure. */
export const demoPlotsDataset: DatasetDef<DemoPlotRow> = {
  module: "demo_plots",
  table: "demo_plots_list",
  select: "*",
  dateKey: "created_at",
  search: ["plot_code", "name", "host_farmer_name", "institution_name", "village", "officer_name"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    review: (q, v) => (v === "yes" ? q.or("awaiting_registration_review.eq.true,awaiting_results_review.eq.true") : q),
    from: (q, v) => q.gte("created_at", `${v}T00:00:00`),
    to: (q, v) => q.lte("created_at", `${v}T23:59:59`),
  },
  sortable: {
    plot_code: "plot_code",
    name: "name",
    status: "status",
    planted_on: "planted_on",
    next_visit_due: "next_visit_due",
    created_at: "created_at",
  },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "demo-plots",
  exportColumns: [
    { header: "demo.fields.code", value: (r) => r.plot_code },
    { header: "demo.fields.name", value: (r) => r.name },
    { header: "demo.fields.status", value: (r) => r.status },
    { header: "demo.fields.crop", value: (r) => r.crop },
    { header: "demo.fields.siteOwner", value: (r) => r.site_owner },
    { header: "demo.fields.hostFarmer", value: (r) => r.host_farmer_name },
    { header: "demo.fields.region", value: (r) => r.region_name },
    { header: "demo.fields.areaM2", value: (r) => r.area_m2 },
    { header: "demo.fields.officer", value: (r) => r.officer_name },
    { header: "demo.fields.plantedOn", value: (r) => r.planted_on },
    { header: "demo.fields.visits", value: (r) => r.visit_count },
    { header: "demo.fields.totalCost", value: (r) => r.total_cost_tzs },
  ],
};
