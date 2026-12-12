import { db, getMeta, parse, setMeta } from "./db";
import { emitChange, enqueue, getFarm, getFarmer, newId, nowIso, refTo } from "./repo";
import type { ActivityPayload, ExpensePayload, HarvestPayload, PullLearning, PullNews } from "./shared/sync-contract";

// Farm records: activities, expenses and harvests ------------------------------
export type RecordKind = "activity" | "expense" | "harvest";

export type LocalRecord = {
  key: string;
  id: string | null;
  kind: RecordKind;
  farm_key: string | null;
  farmer_key: string;
  /** The activity, spending or harvest date (YYYY-MM-DD) */
  on_date: string;
  pending: boolean;
  /** activity_type, category or unit details, as sent or pulled */
  activity_type?: string;
  category?: string;
  amount_tzs?: number;
  quantity?: number | null;
  unit?: string | null;
  product?: string | null;
  crop?: string | null;
  labour_days?: number | null;
  area_ha?: number | null;
  description?: string | null;
  grade?: string | null;
  notes?: string | null;
};

type RecordRow = { key: string; server_id: string | null; kind: string; farm_key: string | null; farmer_key: string; on_date: string; data: string; pending: number };

const toRecord = (r: RecordRow): LocalRecord => ({
  ...parse<Partial<LocalRecord>>(r.data, {}),
  key: r.key,
  id: r.server_id,
  kind: r.kind as RecordKind,
  farm_key: r.farm_key,
  farmer_key: r.farmer_key,
  on_date: r.on_date,
  pending: r.pending === 1,
});

export function listRecords(filter: { farmerKey: string; kind?: RecordKind; limit?: number }): LocalRecord[] {
  const limit = filter.limit ?? 200;
  const rows = filter.kind
    ? db.getAllSync<RecordRow>(
        "select key, server_id, kind, farm_key, farmer_key, on_date, data, pending from records where farmer_key = ? and kind = ? order by on_date desc, updated_at desc limit ?",
        filter.farmerKey,
        filter.kind,
        limit,
      )
    : db.getAllSync<RecordRow>(
        "select key, server_id, kind, farm_key, farmer_key, on_date, data, pending from records where farmer_key = ? order by on_date desc, updated_at desc limit ?",
        filter.farmerKey,
        limit,
      );
  return rows.map(toRecord);
}

/** Money spent and harvests for one farmer, from what is on this phone. */
export function recordTotals(farmerKey: string): { spent: number; harvests: number } {
  const spent = db.getFirstSync<{ n: number | null }>(
    "select sum(json_extract(data, '$.amount_tzs')) as n from records where farmer_key = ? and kind = 'expense'",
    farmerKey,
  )?.n;
  const harvests = db.getFirstSync<{ n: number }>("select count(*) as n from records where farmer_key = ? and kind = 'harvest'", farmerKey)?.n;
  return { spent: Number(spent ?? 0), harvests: harvests ?? 0 };
}

function insertRecord(kind: RecordKind, farmerKey: string, farmKey: string | null, onDate: string, data: Record<string, unknown>, key: string) {
  db.runSync(
    "insert into records (key, client_uuid, kind, farm_key, farmer_key, on_date, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, ?, ?, 1)",
    key,
    key,
    kind,
    farmKey,
    farmerKey,
    onDate,
    JSON.stringify(data),
    nowIso(),
  );
}

export type ActivityInput = Omit<ActivityPayload, "farm">;

/** Logs work done on a farm. Works offline; sent at the next sync. */
export function saveActivity(input: ActivityInput, farmKey: string): string {
  const farm = getFarm(farmKey);
  if (!farm) throw new Error("Farm not found on this phone");
  const key = newId();
  db.withTransactionSync(() => {
    insertRecord("activity", farm.farmer_key, farm.key, input.done_on, { ...input }, key);
    enqueue({ table: "farm_activities", op: "insert", client_uuid: key, payload: { farm: refTo(farm), ...input } }, key);
  });
  emitChange();
  return key;
}

export type ExpenseInput = Omit<ExpensePayload, "farm" | "farmer">;

/** Records money spent, for one farm or for the farmer in general. */
export function saveExpense(input: ExpenseInput, opts: { farmerKey: string; farmKey: string | null }): string {
  const farmer = getFarmer(opts.farmerKey);
  if (!farmer) throw new Error("Farmer not found on this phone");
  const farm = opts.farmKey ? getFarm(opts.farmKey) : null;
  const key = newId();
  db.withTransactionSync(() => {
    insertRecord("expense", farmer.key, farm?.key ?? null, input.spent_on, { ...input }, key);
    enqueue(
      { table: "farm_expenses", op: "insert", client_uuid: key, payload: { ...input, farm: farm ? refTo(farm) : null, farmer: farm ? null : refTo(farmer) } },
      key,
    );
  });
  emitChange();
  return key;
}

export type HarvestInput = Omit<HarvestPayload, "farm">;

export function saveHarvest(input: HarvestInput, farmKey: string): string {
  const farm = getFarm(farmKey);
  if (!farm) throw new Error("Farm not found on this phone");
  const key = newId();
  db.withTransactionSync(() => {
    insertRecord("harvest", farm.farmer_key, farm.key, input.harvested_on, { ...input }, key);
    enqueue({ table: "harvests", op: "insert", client_uuid: key, payload: { farm: refTo(farm), ...input } }, key);
  });
  emitChange();
  return key;
}

// News and learning ------------------------------------------------------------
export function listNews(): PullNews[] {
  return db.getAllSync<{ data: string }>("select data from news").map((r) => parse<PullNews>(r.data, {} as PullNews))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

export function listLearning(): PullLearning[] {
  return db
    .getAllSync<{ data: string }>("select data from learning")
    .map((r) => parse<PullLearning>(r.data, {} as PullLearning))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

export function getLearning(id: string): PullLearning | null {
  const r = db.getFirstSync<{ data: string }>("select data from learning where id = ?", id);
  return r ? parse<PullLearning>(r.data, {} as PullLearning) : null;
}

// Budget planner (next season) ------------------------------------------------
export type Budget = {
  crop: string;
  season: string;
  area_ha: number;
  yield_per_ha: number;
  unit: string;
  price_per_unit: number;
  costs: Record<string, number>;
  updated_at: string;
};

const BUDGET_KEY = "budgets";

export function listBudgets(): Budget[] {
  return Object.values(parse<Record<string, Budget>>(getMeta(BUDGET_KEY), {})).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function saveBudget(b: Omit<Budget, "updated_at">) {
  const all = parse<Record<string, Budget>>(getMeta(BUDGET_KEY), {});
  all[`${b.crop}:${b.season}`] = { ...b, updated_at: nowIso() };
  setMeta(BUDGET_KEY, JSON.stringify(all));
  emitChange();
}

export function removeBudget(crop: string, season: string) {
  const all = parse<Record<string, Budget>>(getMeta(BUDGET_KEY), {});
  delete all[`${crop}:${season}`];
  setMeta(BUDGET_KEY, JSON.stringify(all));
  emitChange();
}

/** What this phone knows about a crop over the last 12 months: spending by category and harvests. */
export function cropHistory(crop: string): { costs: Record<string, number>; harvested: { quantity: number; unit: string }[] } {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const costs: Record<string, number> = {};
  for (const r of db.getAllSync<{ data: string }>("select data from records where kind = 'expense' and on_date >= ? and json_extract(data, '$.crop') = ?", since, crop)) {
    const d = parse<{ category?: string; amount_tzs?: number }>(r.data, {});
    if (d.category) costs[d.category] = (costs[d.category] ?? 0) + Number(d.amount_tzs ?? 0);
  }
  const harvested = db
    .getAllSync<{ data: string }>("select data from records where kind = 'harvest' and on_date >= ? and json_extract(data, '$.crop') = ?", since, crop)
    .map((r) => parse<{ quantity?: number; unit?: string }>(r.data, {}))
    .map((h) => ({ quantity: Number(h.quantity ?? 0), unit: h.unit ?? "" }));
  return { costs, harvested };
}
