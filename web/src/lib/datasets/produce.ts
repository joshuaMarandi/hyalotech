import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type ListingRow = Tables<"produce_listings_list">;
export type InquiryRow = Tables<"produce_inquiries_list">;
export type ProduceOrderRow = Tables<"produce_orders_list">;
export type PurchaseRequestRow = Tables<"purchase_requests_list">;
export type RequestMatchRow = Tables<"request_matches_list">;
export type SupplierRow = Tables<"suppliers_list">;

/** Produce listings (Part 6): farmers' crops on offer to buyers. */
export const listingsDataset: DatasetDef<ListingRow> = {
  module: "produce_listings",
  table: "produce_listings_list",
  dateKey: "created_at",
  select: "*",
  search: ["listing_code", "farmer_name", "farmer_code", "variety", "region_name", "district_name", "ward_name", "crop_name_en"],
  filters: {
    crop: (q, v) => q.eq("crop", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    status: (q, v) => q.eq("status", v),
    availability: (q, v) => q.eq("availability", v),
    grade: (q, v) => q.eq("grade", v),
    farmer: (q, v) => q.eq("farmer_id", v),
    published: (q) => q.eq("status", "published").gt("available_kg", 0),
    verified: (q, v) => (v === "yes" ? q.not("grade_verified_at", "is", null) : q.is("grade_verified_at", null)),
  },
  sortable: { created_at: "created_at", available_kg: "available_kg", harvest_date: "harvest_date", price_tzs: "price_tzs", farmer_name: "farmer_name" },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "produce-listings",
  exportColumns: [
    { header: "produce.fields.code", value: (r) => r.listing_code },
    { header: "produce.fields.status", value: (r) => r.status },
    { header: "produce.fields.farmer", value: (r) => r.farmer_name },
    { header: "produce.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "produce.fields.crop", value: (r) => r.crop_name_en },
    { header: "produce.fields.variety", value: (r) => r.variety },
    { header: "produce.fields.quantity", value: (r) => r.quantity },
    { header: "produce.fields.unit", value: (r) => r.unit },
    { header: "produce.fields.availableKg", value: (r) => r.available_kg },
    { header: "produce.fields.price", value: (r) => r.price_tzs },
    { header: "produce.fields.negotiable", value: (r) => (r.price_negotiable ? "yes" : "no") },
    { header: "produce.fields.harvestDate", value: (r) => r.harvest_date },
    { header: "produce.fields.region", value: (r) => r.region_name },
    { header: "produce.fields.district", value: (r) => r.district_name },
    { header: "produce.fields.ward", value: (r) => r.ward_name },
    { header: "produce.fields.grade", value: (r) => r.grade },
    { header: "produce.fields.gradeVerified", value: (r) => (r.grade_verified_at ? "yes" : "no") },
    { header: "produce.fields.moisture", value: (r) => r.moisture_pct },
    { header: "produce.fields.method", value: (r) => r.production_method },
    { header: "produce.fields.availability", value: (r) => r.availability },
    { header: "produce.fields.availableFrom", value: (r) => r.available_from },
  ],
};

export const inquiriesDataset: DatasetDef<InquiryRow> = {
  module: "produce_inquiries",
  table: "produce_inquiries_list",
  dateKey: "created_at",
  select: "*",
  search: ["listing_code", "farmer_name", "buyer_name", "message"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
  },
  sortable: { created_at: "created_at", status: "status" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "produce-inquiries",
  exportColumns: [
    { header: "produce.fields.date", value: (r) => (r.created_at ?? "").slice(0, 10) },
    { header: "produce.fields.code", value: (r) => r.listing_code },
    { header: "produce.fields.crop", value: (r) => r.crop_name_en },
    { header: "produce.fields.buyer", value: (r) => r.buyer_name },
    { header: "produce.fields.farmer", value: (r) => r.farmer_name },
    { header: "produce.fields.quantityKg", value: (r) => r.quantity_kg },
    { header: "produce.fields.message", value: (r) => r.message },
    { header: "produce.fields.status", value: (r) => r.status },
    { header: "produce.fields.reply", value: (r) => r.reply },
  ],
};

export const produceOrdersDataset: DatasetDef<ProduceOrderRow> = {
  module: "produce_orders",
  table: "produce_orders_list",
  dateKey: "created_at",
  select: "*",
  search: ["order_code", "listing_code", "farmer_name", "buyer_name", "delivery_location"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
    open: (q) => q.in("status", ["pending", "confirmed", "in_transit", "delivered"]),
  },
  sortable: { created_at: "created_at", total_tzs: "total_tzs", quantity_kg: "quantity_kg", status: "status" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "produce-orders",
  exportColumns: [
    { header: "produce.fields.code", value: (r) => r.order_code },
    { header: "produce.fields.date", value: (r) => (r.created_at ?? "").slice(0, 10) },
    { header: "produce.fields.listing", value: (r) => r.listing_code },
    { header: "produce.fields.crop", value: (r) => r.crop_name_en },
    { header: "produce.fields.buyer", value: (r) => r.buyer_name },
    { header: "produce.fields.farmer", value: (r) => r.farmer_name },
    { header: "produce.fields.quantityKg", value: (r) => r.quantity_kg },
    { header: "produce.fields.pricePerKg", value: (r) => r.price_tzs_per_kg },
    { header: "produce.fields.total", value: (r) => r.total_tzs },
    { header: "produce.fields.status", value: (r) => r.status },
    { header: "produce.fields.deliveryLocation", value: (r) => r.delivery_location },
    { header: "produce.fields.deliveryDate", value: (r) => r.delivery_date },
  ],
};

export const purchaseRequestsDataset: DatasetDef<PurchaseRequestRow> = {
  module: "purchase_requests",
  table: "purchase_requests_list",
  dateKey: "created_at",
  select: "*",
  search: ["request_code", "crop_name_en", "variety", "delivery_location", "buyer_name", "notes"],
  filters: {
    status: (q, v) => q.eq("status", v),
    crop: (q, v) => q.eq("crop", v),
  },
  sortable: { created_at: "created_at", quantity_kg: "quantity_kg", delivery_to: "delivery_to" },
  defaultSort: { id: "created_at", desc: true },
  softDelete: true,
  exportName: "purchase-requests",
  exportColumns: [
    { header: "produce.fields.code", value: (r) => r.request_code },
    { header: "produce.fields.date", value: (r) => (r.created_at ?? "").slice(0, 10) },
    { header: "produce.fields.buyer", value: (r) => r.buyer_name },
    { header: "produce.fields.crop", value: (r) => r.crop_name_en },
    { header: "produce.fields.variety", value: (r) => r.variety },
    { header: "produce.fields.quantityKg", value: (r) => r.quantity_kg },
    { header: "produce.fields.matchedKg", value: (r) => r.matched_kg },
    { header: "produce.fields.grade", value: (r) => r.grade },
    { header: "produce.fields.maxMoisture", value: (r) => r.max_moisture_pct },
    { header: "produce.fields.sourcing", value: (r) => r.source_region_names },
    { header: "produce.fields.deliveryLocation", value: (r) => r.delivery_location },
    { header: "produce.fields.deliveryFrom", value: (r) => r.delivery_from },
    { header: "produce.fields.deliveryTo", value: (r) => r.delivery_to },
    { header: "produce.fields.pricePerKg", value: (r) => r.price_tzs_per_kg },
    { header: "produce.fields.buyerType", value: (r) => r.buyer_type },
    { header: "produce.fields.status", value: (r) => r.status },
  ],
};

/** Farmers with produce on offer (and the buyer's saved suppliers). */
export const suppliersDataset: DatasetDef<SupplierRow> = {
  module: "produce_listings",
  table: "suppliers_list",
  select: "*",
  search: ["farmer_name", "farmer_code", "region_name", "district_name"],
  filters: {
    region: (q, v) => q.eq("region_id", Number(v)),
    crop: (q, v) => q.contains("crops", [v]),
    saved: (q) => q.eq("saved", true),
    verified: (q, v) => q.eq("farmer_verified", v === "yes"),
  },
  sortable: { farmer_name: "farmer_name", available_kg: "available_kg", listing_count: "listing_count", last_listed_at: "last_listed_at" },
  defaultSort: { id: "available_kg", desc: true },
  exportName: "suppliers",
  exportColumns: [
    { header: "produce.fields.supplier", value: (r) => r.farmer_name },
    { header: "produce.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "produce.fields.region", value: (r) => r.region_name },
    { header: "produce.fields.district", value: (r) => r.district_name },
    { header: "produce.fields.crops", value: (r) => (r.crops ?? []).join(", ") },
    { header: "produce.fields.listings", value: (r) => r.listing_count },
    { header: "produce.fields.availableKg", value: (r) => r.available_kg },
    { header: "produce.fields.farmerVerified", value: (r) => (r.farmer_verified ? "yes" : "no") },
  ],
};

export type BuyerProfileRow = Tables<"buyer_profiles_list">;

/** Buyer business profiles, for staff who check and verify them. */
export const buyersDataset: DatasetDef<BuyerProfileRow> = {
  module: "buyer_profiles",
  table: "buyer_profiles_list",
  dateKey: "created_at",
  select: "*",
  search: ["business_name", "full_name", "contact_person", "email", "phone", "tin"],
  filters: {
    verified: (q, v) => (v === "yes" ? q.not("verified_at", "is", null) : q.is("verified_at", null)),
    role: (q, v) => q.eq("role_key", v),
    type: (q, v) => q.eq("buyer_type", v),
    region: (q, v) => q.eq("region_id", Number(v)),
  },
  sortable: { created_at: "created_at", business_name: "business_name", verified_at: "verified_at" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "buyers",
  exportColumns: [
    { header: "buyers.fields.business", value: (r) => r.business_name },
    { header: "buyers.fields.contact", value: (r) => r.full_name ?? r.contact_person },
    { header: "users.fields.email", value: (r) => r.email },
    { header: "users.fields.phone", value: (r) => r.phone },
    { header: "buyers.fields.kind", value: (r) => r.role_key },
    { header: "buyers.fields.type", value: (r) => r.buyer_type },
    { header: "geo.region", value: (r) => r.region_name },
    { header: "buyers.fields.tin", value: (r) => r.tin },
    { header: "buyers.fields.registered", value: (r) => r.created_at?.slice(0, 10) },
    { header: "buyers.fields.status", value: (r) => (r.verified_at ? "verified" : "not verified") },
  ],
};
