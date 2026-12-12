import { supabase } from "./supabase";

export type NearDealer = { id: string; dealer_code: string; business_name: string; phone: string | null; address: string | null; region_name: string | null; delivers: boolean; distance_km: number | null };
export type DealerProduct = { id: string; name: string; category: string; pack_size: number | null; pack_unit: string | null; price_tzs: number; in_stock: boolean; description: string | null };
export type MyOrder = {
  id: string;
  order_code: string;
  dealer_name: string;
  dealer_phone: string | null;
  status: "placed" | "accepted" | "prepared" | "completed" | "rejected" | "cancelled";
  payment_status: string;
  fulfilment: string;
  total_tzs: number;
  item_count: number;
  placed_at: string;
  dealer_notes: string | null;
};
export type PriceRef = { id: string; kind: string; name: string; pack_size: number | null; pack_unit: string | null; price_tzs: number; effective_from: string; region_name: string | null };

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

export async function dealersNear(lat: number | null, lng: number | null): Promise<NearDealer[]> {
  const { data, error } = await supabase.rpc("dealers_near", { p_lat: lat, p_lng: lng, p_limit: 30 });
  fail(error);
  return ((data ?? []) as NearDealer[]).filter((d) => d.id);
}

export async function dealerProducts(dealerId: string): Promise<DealerProduct[]> {
  const { data, error } = await supabase
    .from("dealer_products_list")
    .select("id, name, category, pack_size, pack_unit, price_tzs, in_stock, description")
    .eq("dealer_id", dealerId)
    .is("deleted_at", null)
    .order("category")
    .order("name")
    .limit(300);
  fail(error);
  return ((data ?? []) as DealerProduct[]).map((p) => ({ ...p, price_tzs: Number(p.price_tzs) }));
}

export async function myOrders(): Promise<MyOrder[]> {
  const { data, error } = await supabase
    .from("orders_list")
    .select("id, order_code, dealer_name, dealer_phone, status, payment_status, fulfilment, total_tzs, item_count, placed_at, dealer_notes")
    .order("placed_at", { ascending: false })
    .limit(50);
  fail(error);
  return ((data ?? []) as MyOrder[]).map((o) => ({ ...o, total_tzs: Number(o.total_tzs) }));
}

export async function placeOrder(input: {
  farmerId: string;
  dealerId: string;
  items: { product_id: string; quantity: number }[];
  payment: string;
  fulfilment: string;
  notes: string | null;
  clientUuid: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc("place_order", {
    p_farmer_id: input.farmerId,
    p_dealer_id: input.dealerId,
    p_items: input.items,
    p_payment_method: input.payment,
    p_fulfilment: input.fulfilment,
    p_notes: input.notes,
    p_client_uuid: input.clientUuid,
  });
  fail(error);
  return data as string;
}

export async function cancelOrder(id: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_order", { p_order_id: id });
  fail(error);
}

export async function currentPrices(): Promise<PriceRef[]> {
  const { data, error } = await supabase
    .from("price_references_list")
    .select("id, kind, name, pack_size, pack_unit, price_tzs, effective_from, region_name")
    .eq("is_current", true)
    .is("deleted_at", null)
    .order("kind")
    .order("name")
    .limit(200);
  fail(error);
  return ((data ?? []) as PriceRef[]).map((p) => ({ ...p, price_tzs: Number(p.price_tzs) }));
}

export type PnlRow = { id: string; crop: string | null; season: string | null; farm_code: string | null; expense_tzs: number; income_tzs: number; profit_tzs: number };
export type LoanRow = { id: string; loan_code: string; lender_name: string; principal_tzs: number; total_due_tzs: number; paid_tzs: number; balance_tzs: number; due_on: string | null; status: string; is_overdue: boolean };

export async function myPnl(): Promise<PnlRow[]> {
  const { data, error } = await supabase.from("finance_pnl").select("id, crop, season, farm_code, expense_tzs, income_tzs, profit_tzs").order("season", { ascending: false }).limit(100);
  fail(error);
  return ((data ?? []) as PnlRow[]).map((r) => ({ ...r, expense_tzs: Number(r.expense_tzs), income_tzs: Number(r.income_tzs), profit_tzs: Number(r.profit_tzs) }));
}

export async function myLoans(): Promise<LoanRow[]> {
  const { data, error } = await supabase
    .from("loans_list")
    .select("id, loan_code, lender_name, principal_tzs, total_due_tzs, paid_tzs, balance_tzs, due_on, status, is_overdue")
    .is("deleted_at", null)
    .order("issued_on", { ascending: false })
    .limit(50);
  fail(error);
  return ((data ?? []) as LoanRow[]).map((l) => ({
    ...l,
    principal_tzs: Number(l.principal_tzs),
    total_due_tzs: Number(l.total_due_tzs),
    paid_tzs: Number(l.paid_tzs),
    balance_tzs: Number(l.balance_tzs),
  }));
}
