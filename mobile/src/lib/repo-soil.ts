import { db, parse } from "./db";
import { emitChange, enqueue, getFarm, getFarmer, newId, nowIso, queueUpload, refTo } from "./repo";
import type { PullLibraryEntry, PullRecommendation, PullSample, PullScan } from "./shared/sync-contract";

// Soil samples ---------------------------------------------------------------
export type LocalSample = Omit<PullSample, "id"> & {
  id: string | null;
  key: string;
  farm_key: string;
  farmer_key: string;
  pending: boolean;
  notes?: string | null;
  photo_local?: string | null;
};

type SampleRow = { key: string; farm_key: string; farmer_key: string; data: string; pending: number };
const toSample = (r: SampleRow): LocalSample => ({ ...parse<LocalSample>(r.data, {} as LocalSample), key: r.key, farm_key: r.farm_key, farmer_key: r.farmer_key, pending: r.pending === 1 });

export function listSamples(filter: { farmerKey?: string } = {}): LocalSample[] {
  const rows = filter.farmerKey
    ? db.getAllSync<SampleRow>("select key, farm_key, farmer_key, data, pending from samples where farmer_key = ? order by updated_at desc", filter.farmerKey)
    : db.getAllSync<SampleRow>("select key, farm_key, farmer_key, data, pending from samples order by updated_at desc limit 200");
  return rows.map(toSample);
}

export function getSample(key: string): LocalSample | null {
  const r = db.getFirstSync<SampleRow>("select key, farm_key, farmer_key, data, pending from samples where key = ? or server_id = ?", key, key);
  return r ? toSample(r) : null;
}

export type SampleInput = { sampled_on: string; depth_cm: number | null; lat: number | null; lng: number | null; notes: string | null };

/** Records a sample taken in the field; the photo of the site is optional. */
export function saveSample(input: SampleInput, opts: { farmKey: string; photoUri?: string | null }): string {
  const farm = getFarm(opts.farmKey);
  if (!farm) throw new Error("Farm not found on this phone");
  const farmer = getFarmer(farm.farmer_key);
  const key = newId();
  db.withTransactionSync(() => {
    const data: LocalSample = {
      id: null,
      key,
      client_uuid: key,
      sample_code: "",
      farm_id: farm.id,
      farmer_id: farmer?.id ?? "",
      farm_key: farm.key,
      farmer_key: farm.farmer_key,
      sampled_on: input.sampled_on,
      depth_cm: input.depth_cm,
      notes: input.notes,
      status: "collected",
      lab_name: null,
      result: null,
      updated_at: nowIso(),
      pending: true,
      photo_local: opts.photoUri ?? null,
    };
    db.runSync(
      "insert into samples (key, client_uuid, farm_key, farmer_key, status, data, updated_at, pending) values (?, ?, ?, ?, 'collected', ?, ?, 1)",
      key,
      key,
      farm.key,
      farm.farmer_key,
      JSON.stringify(data),
      data.updated_at,
    );
    const itemId = enqueue(
      {
        table: "soil_samples",
        op: "insert",
        client_uuid: key,
        payload: { farm: refTo(farm), ...input, has_photo: Boolean(opts.photoUri) },
      },
      key,
    );
    if (opts.photoUri) queueUpload({ itemId, localUri: opts.photoUri });
  });
  emitChange();
  return key;
}

// Pest scans -----------------------------------------------------------------
export type LocalScan = Omit<PullScan, "id" | "scan_code"> & {
  id: string | null;
  scan_code: string;
  farmer_key: string;
  pending: boolean;
  diagnose: "waiting" | "done";
  photo_local: string | null;
  photo_item_id?: string | null;
  notes?: string | null;
};

type ScanRow = { client_uuid: string; farmer_key: string; diagnose: string; data: string; pending: number };
const toScan = (r: ScanRow): LocalScan => ({
  ...parse<LocalScan>(r.data, {} as LocalScan),
  client_uuid: r.client_uuid,
  farmer_key: r.farmer_key,
  diagnose: r.diagnose === "done" ? "done" : "waiting",
  pending: r.pending === 1,
});

export function listScans(): LocalScan[] {
  return db
    .getAllSync<ScanRow>("select client_uuid, farmer_key, diagnose, data, pending from scans order by coalesce(json_extract(data, '$.created_at'), updated_at) desc limit 200")
    .map(toScan);
}

export function getScan(clientUuid: string): LocalScan | null {
  const r = db.getFirstSync<ScanRow>("select client_uuid, farmer_key, diagnose, data, pending from scans where client_uuid = ? or server_id = ?", clientUuid, clientUuid);
  return r ? toScan(r) : null;
}

export type ScanInput = { crop: string | null; lat: number | null; lng: number | null; notes: string | null };

/** Saves a scan with its photo; the diagnosis is requested after the photo is uploaded. */
export function saveScan(input: ScanInput, opts: { farmerKey: string; farmKey?: string | null; photoUri: string }): string {
  const farmer = getFarmer(opts.farmerKey);
  if (!farmer) throw new Error("Farmer not found on this phone");
  const farm = opts.farmKey ? getFarm(opts.farmKey) : null;
  const key = newId();
  db.withTransactionSync(() => {
    const itemId = enqueue(
      {
        table: "pest_scans",
        op: "insert",
        client_uuid: key,
        payload: { farmer: refTo(farmer), farm: farm ? refTo(farm) : null, ...input, has_photo: true },
      },
      key,
    );
    queueUpload({ itemId, localUri: opts.photoUri });
    const data: LocalScan = {
      id: null,
      client_uuid: key,
      scan_code: "",
      farmer_id: farmer.id,
      farmer_key: farmer.key,
      crop: input.crop,
      notes: input.notes,
      status: "pending",
      ai_status: "pending",
      confidence: null,
      top_code: null,
      final_code: null,
      review_note: null,
      created_at: nowIso(),
      updated_at: nowIso(),
      pending: true,
      diagnose: "waiting",
      photo_local: opts.photoUri,
      photo_item_id: itemId,
    };
    db.runSync(
      "insert into scans (client_uuid, farmer_key, status, diagnose, data, updated_at, pending) values (?, ?, 'pending', 'waiting', ?, ?, 1)",
      key,
      farmer.key,
      JSON.stringify(data),
      data.updated_at,
    );
  });
  emitChange();
  return key;
}

/** Synced scans whose photo is on the server and that still need a diagnosis request. */
export function scansToDiagnose(): { client_uuid: string; server_id: string }[] {
  return db.getAllSync<{ client_uuid: string; server_id: string }>(
    `select s.client_uuid, s.server_id from scans s
      where s.server_id is not null and s.diagnose = 'waiting'
        and not exists (select 1 from uploads u where u.item_id = json_extract(s.data, '$.photo_item_id'))
        and not exists (select 1 from outbox o where o.record_key = s.client_uuid)`,
  );
}

export function markDiagnosed(clientUuid: string, patch: Partial<LocalScan>) {
  const current = getScan(clientUuid);
  if (!current) return;
  const { pending: _p, farmer_key: _f, diagnose: _d, ...rest } = current;
  db.runSync(
    "update scans set diagnose = 'done', status = ?, data = ? where client_uuid = ?",
    patch.status ?? current.status,
    JSON.stringify({ ...rest, ...patch }),
    clientUuid,
  );
  emitChange();
}

// Approved plans -------------------------------------------------------------
export type LocalPlan = PullRecommendation;

export function listPlans(farmerId?: string | null): LocalPlan[] {
  const rows = farmerId
    ? db.getAllSync<{ data: string }>("select data from plans where farmer_id = ? order by updated_at desc", farmerId)
    : db.getAllSync<{ data: string }>("select data from plans order by updated_at desc");
  return rows.map((r) => parse<LocalPlan>(r.data, {} as LocalPlan));
}

export function getPlan(id: string): LocalPlan | null {
  const r = db.getFirstSync<{ data: string }>("select data from plans where id = ?", id);
  return r ? parse<LocalPlan>(r.data, {} as LocalPlan) : null;
}

/** Ticks a calendar task off (or back on); applied locally at once and synced later. */
export function setTaskDone(planId: string, entryId: string, done: boolean) {
  const plan = getPlan(planId);
  if (!plan) return;
  const at = done ? nowIso() : null;
  db.withTransactionSync(() => {
    const next = { ...plan, calendar: plan.calendar.map((c) => (c.id === entryId ? { ...c, done_at: at } : c)) };
    db.runSync("update plans set data = ? where id = ?", JSON.stringify(next), planId);
    // Only the latest tick for an entry needs to reach the server.
    db.runSync("delete from outbox where table_name = 'application_calendar' and record_key = ? and state = 'pending'", entryId);
    enqueue({ table: "application_calendar", op: "done", target: { id: entryId }, done, done_at: at }, entryId);
  });
  emitChange();
}

/** Calendar tasks still to do, soonest first, across all plans on the phone. */
export function upcomingTasks(): { plan: LocalPlan; entry: LocalPlan["calendar"][number] }[] {
  return listPlans()
    .flatMap((plan) => plan.calendar.filter((c) => !c.done_at).map((entry) => ({ plan, entry })))
    .sort((a, b) => a.entry.due_on.localeCompare(b.entry.due_on));
}

// Pest library ---------------------------------------------------------------
export function getLibraryEntry(code: string | null | undefined): PullLibraryEntry | null {
  if (!code) return null;
  const r = db.getFirstSync<{ data: string }>("select data from library where code = ?", code);
  return r ? parse<PullLibraryEntry>(r.data, {} as PullLibraryEntry) : null;
}
