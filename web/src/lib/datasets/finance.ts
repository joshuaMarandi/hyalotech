import type { Tables } from "@/lib/database.types";
import type { DatasetDef, FilterFn } from "@/lib/list";

export type ExpenseRow = Tables<"farm_expenses_list">;
export type HarvestRow = Tables<"harvests_list">;
export type SaleRow = Tables<"harvest_sales_list">;
export type LoanRow = Tables<"loans_list">;
export type PnlRow = Tables<"finance_pnl">;

const common: Record<string, FilterFn> = {
  region: (q, v) => q.eq("region_id", Number(v)),
  crop: (q, v) => q.eq("crop", v),
  season: (q, v) => q.eq("season", v),
  farmer: (q, v) => q.eq("farmer_id", v),
  farm: (q, v) => q.eq("farm_id", v),
};

export const expensesDataset: DatasetDef<ExpenseRow> = {
  module: "expenses",
  table: "farm_expenses_list",
  dateKey: "spent_on",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "description", "notes", "season", "item_name", "subcategory_name_en", "subcategory_name_sw"],
  filters: {
    ...common,
    category: (q, v) => q.eq("category_code", v),
    subcategory: (q, v) => q.eq("subcategory_id", v),
    review: (q, v) => q.eq("needs_review", v === "yes"),
  },
  sortable: { spent_on: "spent_on", amount_tzs: "amount_tzs", farmer_name: "farmer_name", category_code: "category_code", season: "season" },
  defaultSort: { id: "spent_on", desc: true },
  softDelete: true,
  exportName: "expenses",
  exportColumns: [
    { header: "finance.fields.date", value: (r) => r.spent_on },
    { header: "finance.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "finance.fields.farmer", value: (r) => r.farmer_name },
    { header: "finance.fields.farm", value: (r) => r.farm_code },
    { header: "finance.fields.region", value: (r) => r.region_name },
    { header: "finance.fields.crop", value: (r) => r.crop },
    { header: "finance.fields.season", value: (r) => r.season },
    { header: "finance.fields.plot", value: (r) => (r.plot_is_whole_farm ? "Whole farm" : r.plot_name) },
    { header: "finance.fields.mainCategory", value: (r) => r.category_name_en },
    { header: "finance.fields.subcategory", value: (r) => r.subcategory_name_en },
    { header: "finance.fields.item", value: (r) => r.item_name },
    { header: "finance.fields.quantity", value: (r) => r.quantity },
    { header: "finance.fields.unit", value: (r) => r.quantity_unit },
    { header: "finance.fields.amount", value: (r) => r.amount_tzs },
    { header: "finance.needsReview", value: (r) => (r.needs_review ? "yes" : "") },
    { header: "finance.receipts.title", value: (r) => r.receipt_count },
    { header: "finance.fields.description", value: (r) => r.description },
    { header: "finance.fields.notes", value: (r) => r.notes },
  ],
};

export const harvestsDataset: DatasetDef<HarvestRow> = {
  module: "harvests",
  table: "harvests_list",
  dateKey: "harvested_on",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "grade", "notes", "season"],
  filters: common,
  sortable: { harvested_on: "harvested_on", quantity: "quantity", farmer_name: "farmer_name", season: "season" },
  defaultSort: { id: "harvested_on", desc: true },
  softDelete: true,
  exportName: "harvests",
  exportColumns: [
    { header: "finance.fields.date", value: (r) => r.harvested_on },
    { header: "finance.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "finance.fields.farmer", value: (r) => r.farmer_name },
    { header: "finance.fields.farm", value: (r) => r.farm_code },
    { header: "finance.fields.region", value: (r) => r.region_name },
    { header: "finance.fields.crop", value: (r) => r.crop },
    { header: "finance.fields.season", value: (r) => r.season },
    { header: "finance.fields.quantity", value: (r) => r.quantity },
    { header: "finance.fields.unit", value: (r) => r.unit },
    { header: "finance.fields.grade", value: (r) => r.grade },
    { header: "finance.fields.sold", value: (r) => r.sold_quantity },
    { header: "finance.fields.income", value: (r) => r.sold_amount_tzs },
    { header: "finance.fields.notes", value: (r) => r.notes },
  ],
};

export const salesDataset: DatasetDef<SaleRow> = {
  module: "harvests",
  table: "harvest_sales_list",
  dateKey: "sold_on",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "buyer", "notes", "season"],
  filters: { ...common, payment: (q, v) => q.eq("payment_method", v) },
  sortable: { sold_on: "sold_on", amount_tzs: "amount_tzs", farmer_name: "farmer_name", season: "season" },
  defaultSort: { id: "sold_on", desc: true },
  softDelete: true,
  exportName: "sales",
  exportColumns: [
    { header: "finance.fields.date", value: (r) => r.sold_on },
    { header: "finance.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "finance.fields.farmer", value: (r) => r.farmer_name },
    { header: "finance.fields.farm", value: (r) => r.farm_code },
    { header: "finance.fields.region", value: (r) => r.region_name },
    { header: "finance.fields.crop", value: (r) => r.crop },
    { header: "finance.fields.season", value: (r) => r.season },
    { header: "finance.fields.quantity", value: (r) => r.quantity },
    { header: "finance.fields.unit", value: (r) => r.unit },
    { header: "finance.fields.unitPrice", value: (r) => r.unit_price_tzs },
    { header: "finance.fields.amount", value: (r) => r.amount_tzs },
    { header: "finance.fields.buyer", value: (r) => r.buyer },
    { header: "finance.fields.paymentMethod", value: (r) => r.payment_method },
    { header: "finance.fields.notes", value: (r) => r.notes },
  ],
};

export const loansDataset: DatasetDef<LoanRow> = {
  module: "loans",
  table: "loans_list",
  dateKey: "issued_on",
  select: "*",
  search: ["farmer_name", "farmer_code", "loan_code", "lender_name", "purpose"],
  filters: {
    region: common.region,
    farmer: common.farmer,
    status: (q, v) => (v === "overdue" ? q.eq("is_overdue", true) : q.eq("status", v)),
    lender: (q, v) => q.eq("lender_type", v),
  },
  sortable: { issued_on: "issued_on", due_on: "due_on", principal_tzs: "principal_tzs", balance_tzs: "balance_tzs", farmer_name: "farmer_name" },
  defaultSort: { id: "issued_on", desc: true },
  softDelete: true,
  exportName: "loans",
  exportColumns: [
    { header: "finance.fields.loanCode", value: (r) => r.loan_code },
    { header: "finance.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "finance.fields.farmer", value: (r) => r.farmer_name },
    { header: "finance.fields.region", value: (r) => r.region_name },
    { header: "finance.fields.lenderType", value: (r) => r.lender_type },
    { header: "finance.fields.lender", value: (r) => r.lender_name },
    { header: "finance.fields.purpose", value: (r) => r.purpose },
    { header: "finance.fields.principal", value: (r) => r.principal_tzs },
    { header: "finance.fields.interest", value: (r) => r.interest_rate_pct },
    { header: "finance.fields.totalDue", value: (r) => r.total_due_tzs },
    { header: "finance.fields.paid", value: (r) => r.paid_tzs },
    { header: "finance.fields.balance", value: (r) => r.balance_tzs },
    { header: "finance.fields.issuedOn", value: (r) => r.issued_on },
    { header: "finance.fields.dueOn", value: (r) => r.due_on },
    { header: "finance.fields.status", value: (r) => r.status },
  ],
};

export const pnlDataset: DatasetDef<PnlRow> = {
  module: "finance",
  table: "finance_pnl",
  select: "*",
  search: ["farmer_name", "farmer_code", "farm_code", "season"],
  filters: common,
  sortable: { profit_tzs: "profit_tzs", income_tzs: "income_tzs", expense_tzs: "expense_tzs", farmer_name: "farmer_name", season: "season", crop: "crop" },
  defaultSort: { id: "season", desc: true },
  exportName: "profit-and-loss",
  exportColumns: [
    { header: "finance.fields.farmerCode", value: (r) => r.farmer_code },
    { header: "finance.fields.farmer", value: (r) => r.farmer_name },
    { header: "finance.fields.farm", value: (r) => r.farm_code },
    { header: "finance.fields.region", value: (r) => r.region_name },
    { header: "finance.fields.crop", value: (r) => r.crop },
    { header: "finance.fields.season", value: (r) => r.season },
    { header: "finance.fields.expenses", value: (r) => r.expense_tzs },
    { header: "finance.fields.income", value: (r) => r.income_tzs },
    { header: "finance.fields.profit", value: (r) => r.profit_tzs },
  ],
};
