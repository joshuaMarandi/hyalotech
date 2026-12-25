import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type TrainingRow = Tables<"trainings_list">;
export type LearningRow = Tables<"learning_resources">;
export type TicketRow = Tables<"support_tickets_list">;
export type NewsRow = Tables<"news_posts">;
export type SavedReportRow = Tables<"saved_reports_list">;

/** Training sessions (FR-KNW-01). */
export const trainingsDataset: DatasetDef<TrainingRow> = {
  module: "trainings",
  table: "trainings_list",
  dateKey: "starts_at",
  select: "*",
  search: ["title", "venue", "trainer", "description"],
  filters: {
    topic: (q, v) => q.eq("topic", v),
    status: (q, v) => q.eq("status", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    when: (q, v) => (v === "upcoming" ? q.gte("starts_at", new Date().toISOString()) : q.lte("starts_at", new Date().toISOString())),
  },
  sortable: { starts_at: "starts_at", title: "title", attended_count: "attended_count" },
  defaultSort: { id: "starts_at", desc: true },
  softDelete: true,
  exportName: "trainings",
  exportColumns: [
    { header: "trainings.fields.title", value: (r) => r.title },
    { header: "trainings.fields.topic", value: (r) => r.topic },
    { header: "trainings.fields.startsAt", value: (r) => r.starts_at },
    { header: "trainings.fields.endsAt", value: (r) => r.ends_at },
    { header: "trainings.fields.venue", value: (r) => r.venue },
    { header: "trainings.fields.district", value: (r) => r.district_name },
    { header: "trainings.fields.region", value: (r) => r.region_name },
    { header: "trainings.fields.trainer", value: (r) => r.trainer },
    { header: "trainings.fields.capacity", value: (r) => r.capacity },
    { header: "trainings.fields.registered", value: (r) => r.registered_count },
    { header: "trainings.fields.attended", value: (r) => r.attended_count },
    { header: "trainings.fields.status", value: (r) => r.status },
  ],
};

/** Learning centre (FR-KNW-02). */
export const learningDataset: DatasetDef<LearningRow> = {
  module: "learning_resources",
  table: "learning_resources",
  select: "*",
  search: ["title_en", "title_sw", "summary_en", "summary_sw", "body_en", "body_sw"],
  filters: {
    kind: (q, v) => q.eq("kind", v),
    category: (q, v) => q.eq("category", v),
    crop: (q, v) => q.contains("crops", [v]),
    published: (q, v) => q.eq("published", v === "yes"),
  },
  sortable: { published_at: "published_at", title_en: "title_en", updated_at: "updated_at" },
  defaultSort: { id: "updated_at", desc: true },
  softDelete: true,
  exportName: "learning-resources",
  exportColumns: [
    { header: "learning.fields.titleEn", value: (r) => r.title_en },
    { header: "learning.fields.titleSw", value: (r) => r.title_sw },
    { header: "learning.fields.kind", value: (r) => r.kind },
    { header: "learning.fields.category", value: (r) => r.category },
    { header: "learning.fields.crops", value: (r) => (r.crops ?? []).join(", ") },
    { header: "learning.fields.published", value: (r) => (r.published ? "yes" : "no") },
    { header: "learning.fields.publishedAt", value: (r) => r.published_at },
  ],
};

/** Support tickets (FR-KNW-03). */
export const ticketsDataset: DatasetDef<TicketRow> = {
  module: "support_tickets",
  table: "support_tickets_list",
  dateKey: "created_at",
  select: "*",
  search: ["ticket_code", "subject", "body", "raised_by_name", "farmer_code"],
  filters: {
    status: (q, v) => (v === "unresolved" ? q.not("status", "eq", "resolved") : q.eq("status", v)),
    category: (q, v) => q.eq("category", v),
    priority: (q, v) => q.eq("priority", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    assigned: (q, v) => (v === "none" ? q.is("assigned_to", null) : q.eq("assigned_to", v)),
  },
  sortable: { created_at: "created_at", updated_at: "updated_at", priority: "priority", status: "status" },
  defaultSort: { id: "updated_at", desc: true },
  softDelete: true,
  exportName: "support-tickets",
  exportColumns: [
    { header: "tickets.fields.code", value: (r) => r.ticket_code },
    { header: "tickets.fields.createdAt", value: (r) => r.created_at },
    { header: "tickets.fields.subject", value: (r) => r.subject },
    { header: "tickets.fields.category", value: (r) => r.category },
    { header: "tickets.fields.priority", value: (r) => r.priority },
    { header: "tickets.fields.status", value: (r) => r.status },
    { header: "tickets.fields.raisedBy", value: (r) => r.raised_by_name },
    { header: "tickets.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "tickets.fields.region", value: (r) => r.region_name },
    { header: "tickets.fields.assignedTo", value: (r) => r.assigned_to_name },
    { header: "tickets.fields.messages", value: (r) => r.message_count },
    { header: "tickets.fields.resolvedAt", value: (r) => r.resolved_at },
  ],
};

/** News and announcements (FR-KNW-04). */
export const newsDataset: DatasetDef<NewsRow> = {
  module: "news",
  table: "news_posts",
  select: "*",
  search: ["title_en", "title_sw", "body_en", "body_sw"],
  filters: { published: (q, v) => q.eq("published", v === "yes") },
  sortable: { published_at: "published_at", title_en: "title_en", updated_at: "updated_at" },
  defaultSort: { id: "published_at", desc: true },
  softDelete: true,
  exportName: "news",
  exportColumns: [
    { header: "news.fields.titleEn", value: (r) => r.title_en },
    { header: "news.fields.titleSw", value: (r) => r.title_sw },
    { header: "news.fields.audience", value: (r) => (r.audience ?? []).join(", ") },
    { header: "news.fields.published", value: (r) => (r.published ? "yes" : "no") },
    { header: "news.fields.publishedAt", value: (r) => r.published_at },
    { header: "news.fields.expiresOn", value: (r) => r.expires_on },
  ],
};

/** Saved reports: a named list view (dataset, search, filters, sort) to run again (FR-RPT-02). */
export const savedReportsDataset: DatasetDef<SavedReportRow> = {
  module: "reports",
  table: "saved_reports_list",
  select: "*",
  search: ["name", "description", "dataset", "owner_name"],
  filters: {
    dataset: (q, v) => q.eq("dataset", v),
    shared: (q, v) => q.eq("shared", v === "yes"),
  },
  sortable: { name: "name", updated_at: "updated_at", dataset: "dataset" },
  defaultSort: { id: "updated_at", desc: true },
  exportName: "saved-reports",
  exportColumns: [
    { header: "reports.fields.name", value: (r) => r.name },
    { header: "reports.fields.description", value: (r) => r.description },
    { header: "reports.fields.dataset", value: (r) => r.dataset },
    { header: "reports.fields.owner", value: (r) => r.owner_name },
    { header: "reports.fields.shared", value: (r) => (r.shared ? "yes" : "no") },
    { header: "reports.fields.updatedAt", value: (r) => r.updated_at },
  ],
};
