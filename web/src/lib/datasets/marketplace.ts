import type { Tables } from "@/lib/database.types";
import type { DatasetDef } from "@/lib/list";

export type PriceRow = Tables<"price_references_list">;
export type DealerRow = Tables<"agro_dealers_list">;
export type ProductRow = Tables<"dealer_products_list">;
export type OrderRow = Tables<"orders_list">;
export type ProviderRow = Tables<"financial_providers_list">;
export type LinkageRow = Tables<"linkage_requests_list">;

/** Fertilizer and pesticide price references (FR-FIN-07). */
export const pricesDataset: DatasetDef<PriceRow> = {
  module: "price_references",
  table: "price_references_list",
  select: "*",
  search: ["name", "source", "notes"],
  filters: {
    kind: (q, v) => q.eq("kind", v),
    region: (q, v) => (v === "national" ? q.is("region_id", null) : q.eq("region_id", Number(v))),
    current: (q, v) => q.eq("is_current", v === "yes"),
  },
  sortable: { name: "name", price_tzs: "price_tzs", price_per_unit_tzs: "price_per_unit_tzs", effective_from: "effective_from" },
  defaultSort: { id: "effective_from", desc: true },
  softDelete: true,
  exportName: "price-references",
  exportColumns: [
    { header: "prices.fields.kind", value: (r) => r.kind },
    { header: "prices.fields.name", value: (r) => r.name },
    { header: "prices.fields.packSize", value: (r) => r.pack_size },
    { header: "prices.fields.packUnit", value: (r) => r.pack_unit },
    { header: "prices.fields.price", value: (r) => r.price_tzs },
    { header: "prices.fields.perUnit", value: (r) => r.price_per_unit_tzs },
    { header: "prices.fields.region", value: (r) => r.region_name },
    { header: "prices.fields.from", value: (r) => r.effective_from },
    { header: "prices.fields.to", value: (r) => r.effective_to },
    { header: "prices.fields.source", value: (r) => r.source },
  ],
};

export const dealersDataset: DatasetDef<DealerRow> = {
  module: "agro_dealers",
  table: "agro_dealers_list",
  select: "*",
  search: ["business_name", "dealer_code", "contact_name", "phone", "address", "district_name"],
  filters: {
    region: (q, v) => q.eq("region_id", Number(v)),
    status: (q, v) => q.eq("status", v),
    delivers: (q, v) => q.eq("delivers", v === "yes"),
  },
  sortable: { business_name: "business_name", dealer_code: "dealer_code", region_name: "region_name", product_count: "product_count" },
  defaultSort: { id: "business_name", desc: false },
  softDelete: true,
  exportName: "agro-dealers",
  exportColumns: [
    { header: "dealers.fields.code", value: (r) => r.dealer_code },
    { header: "dealers.fields.name", value: (r) => r.business_name },
    { header: "dealers.fields.contact", value: (r) => r.contact_name },
    { header: "dealers.fields.phone", value: (r) => r.phone },
    { header: "dealers.fields.email", value: (r) => r.email },
    { header: "dealers.fields.licence", value: (r) => r.licence_no },
    { header: "dealers.fields.region", value: (r) => r.region_name },
    { header: "dealers.fields.district", value: (r) => r.district_name },
    { header: "dealers.fields.address", value: (r) => r.address },
    { header: "dealers.fields.lat", value: (r) => r.lat },
    { header: "dealers.fields.lng", value: (r) => r.lng },
    { header: "dealers.fields.gpsAccuracy", value: (r) => r.gps_accuracy_m },
    { header: "dealers.fields.locationSource", value: (r) => r.location_source },
    { header: "dealers.fields.delivers", value: (r) => (r.delivers ? "yes" : "no") },
    { header: "dealers.fields.products", value: (r) => r.product_count },
    { header: "dealers.fields.status", value: (r) => r.status },
  ],
};

export const dealerProductsDataset: DatasetDef<ProductRow> = {
  module: "dealer_products",
  table: "dealer_products_list",
  select: "*",
  search: ["name", "dealer_name", "description"],
  filters: {
    category: (q, v) => q.eq("category", v),
    dealer: (q, v) => q.eq("dealer_id", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    stock: (q, v) => q.eq("stock_status", v),
  },
  sortable: { name: "name", price_tzs: "price_tzs", dealer_name: "dealer_name", category: "category", stock_status: "stock_status" },
  defaultSort: { id: "name", desc: false },
  softDelete: true,
  exportName: "dealer-products",
  exportColumns: [
    { header: "products.fields.name", value: (r) => r.name },
    { header: "products.fields.category", value: (r) => r.category },
    { header: "products.fields.dealer", value: (r) => r.dealer_name },
    { header: "products.fields.region", value: (r) => r.region_name },
    { header: "products.fields.packSize", value: (r) => r.pack_size },
    { header: "products.fields.packUnit", value: (r) => r.pack_unit },
    { header: "products.fields.price", value: (r) => r.price_tzs },
    { header: "products.fields.stock", value: (r) => r.stock_status },
  ],
};

export const ordersDataset: DatasetDef<OrderRow> = {
  module: "orders",
  table: "orders_list",
  dateKey: "placed_at",
  select: "*",
  search: ["order_code", "farmer_name", "farmer_code", "dealer_name"],
  filters: {
    status: (q, v) => (v === "open" ? q.not("status", "in", "(completed,rejected,cancelled)") : q.eq("status", v)),
    payment: (q, v) => q.eq("payment_status", v),
    dealer: (q, v) => q.eq("dealer_id", v),
    region: (q, v) => q.eq("region_id", Number(v)),
    farmer: (q, v) => q.eq("farmer_id", v),
  },
  sortable: { placed_at: "placed_at", total_tzs: "total_tzs", farmer_name: "farmer_name", dealer_name: "dealer_name", status: "status" },
  defaultSort: { id: "placed_at", desc: true },
  exportName: "orders",
  exportColumns: [
    { header: "orders.fields.code", value: (r) => r.order_code },
    { header: "orders.fields.placedAt", value: (r) => r.placed_at },
    { header: "orders.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "orders.fields.farmer", value: (r) => r.farmer_name },
    { header: "orders.fields.dealer", value: (r) => r.dealer_name },
    { header: "orders.fields.items", value: (r) => r.item_count },
    { header: "orders.fields.total", value: (r) => r.total_tzs },
    { header: "orders.fields.status", value: (r) => r.status },
    { header: "orders.fields.fulfilment", value: (r) => r.fulfilment },
    { header: "orders.fields.paymentMethod", value: (r) => r.payment_method },
    { header: "orders.fields.paymentStatus", value: (r) => r.payment_status },
    { header: "orders.fields.completedAt", value: (r) => r.completed_at },
  ],
};

export const providersDataset: DatasetDef<ProviderRow> = {
  module: "financial_providers",
  table: "financial_providers_list",
  select: "*",
  search: ["name", "provider_code", "contact_name", "phone", "description"],
  filters: {
    kind: (q, v) => q.eq("kind", v),
    service: (q, v) => q.contains("services", [v]),
    region: (q, v) => q.eq("region_id", Number(v)),
    status: (q, v) => q.eq("status", v),
  },
  sortable: { name: "name", provider_code: "provider_code", linked_farmers: "linked_farmers" },
  defaultSort: { id: "name", desc: false },
  softDelete: true,
  exportName: "financial-providers",
  exportColumns: [
    { header: "providers.fields.code", value: (r) => r.provider_code },
    { header: "providers.fields.name", value: (r) => r.name },
    { header: "providers.fields.kind", value: (r) => r.kind },
    { header: "providers.fields.services", value: (r) => (r.services ?? []).join(", ") },
    { header: "providers.fields.contact", value: (r) => r.contact_name },
    { header: "providers.fields.phone", value: (r) => r.phone },
    { header: "providers.fields.email", value: (r) => r.email },
    { header: "providers.fields.region", value: (r) => r.region_name },
    { header: "providers.fields.linked", value: (r) => r.linked_farmers },
    { header: "providers.fields.status", value: (r) => r.status },
  ],
};

export const linkagesDataset: DatasetDef<LinkageRow> = {
  module: "financial_providers",
  table: "linkage_requests_list",
  dateKey: "created_at",
  select: "*",
  search: ["request_code", "farmer_code", "farmer_name", "provider_name"],
  filters: {
    status: (q, v) => q.eq("status", v),
    purpose: (q, v) => q.eq("purpose", v),
    provider: (q, v) => q.eq("provider_id", v),
  },
  sortable: { created_at: "created_at", provider_name: "provider_name", status: "status" },
  defaultSort: { id: "created_at", desc: true },
  exportName: "linkage-requests",
  exportColumns: [
    { header: "providers.links.fields.code", value: (r) => r.request_code },
    { header: "providers.links.fields.date", value: (r) => r.created_at },
    { header: "providers.fields.name", value: (r) => r.provider_name },
    { header: "providers.links.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "providers.links.fields.farmer", value: (r) => r.farmer_name },
    { header: "providers.links.fields.purpose", value: (r) => r.purpose },
    { header: "providers.links.fields.status", value: (r) => r.status },
    { header: "providers.links.fields.decidedAt", value: (r) => r.decided_at },
  ],
};
