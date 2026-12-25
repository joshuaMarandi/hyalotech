import { useMemo, useSyncExternalStore } from "react";
import * as Crypto from "expo-crypto";
import { db, parse } from "./db";
import { foldIntoInsert } from "./sync-engine";
import type {
  FarmPayload,
  FarmerPayload,
  PullAssignment,
  PullFarm,
  PullFarmer,
  PullReference,
  PullSurvey,
  PushItem,
  ResponsePayload,
  ResponseAttachment,
} from "./shared/sync-contract";
import type { Answers } from "./shared/survey-logic";

// Change signal: screens re-read local data when anything is written. -------
let version = 0;
const listeners = new Set<() => void>();
export function emitChange() {
  version++;
  for (const l of listeners) l();
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** Re-runs a synchronous local query whenever local data changes. */
export function useLocal<T>(query: () => T, deps: unknown[] = []): T {
  const v = useSyncExternalStore(subscribe, () => version);
  // The query reads SQLite; it depends on the change counter and the caller's deps.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(query, [v, ...deps]);
}

export const newId = () => Crypto.randomUUID();
const now = () => new Date().toISOString();

// Local record shapes --------------------------------------------------------
export type LocalFarmer = PullFarmer & { key: string; pending: boolean; photo_local?: string | null };
export type LocalFarm = PullFarm & { key: string; farmer_key: string; pending: boolean; photos_local?: string[] };
export type LocalResponse = {
  client_uuid: string;
  server_id: string | null;
  survey_id: string;
  version_id: string;
  assignment_id: string | null;
  farmer_key: string | null;
  farm_key: string | null;
  validation_status: "pending" | "valid" | "needs_correction";
  review_note: string | null;
  answers: Answers;
  lat: number | null;
  lng: number | null;
  gps_accuracy_m: number | null;
  started_at: string | null;
  submitted_at: string;
  pending: boolean;
  /** Supporting documents and photos; files under survey-attachments/<client_uuid>/ */
  attachments?: ResponseAttachment[];
};

type Row = { key: string; data: string; pending: number; server_id: string | null; client_uuid: string | null };

// Outbox ---------------------------------------------------------------------
type ItemInput = PushItem extends infer I ? (I extends PushItem ? Omit<I, "item_id" | "client_ts"> : never) : never;

export function enqueue(item: ItemInput, recordKey: string | null): string {
  const itemId = newId();
  const full = { ...item, item_id: itemId, client_ts: now() } as PushItem;
  db.runSync(
    "insert into outbox (item_id, table_name, op, record_key, body, created_at) values (?, ?, ?, ?, ?, ?)",
    itemId,
    full.table,
    full.op,
    recordKey,
    JSON.stringify(full),
    now(),
  );
  return itemId;
}

/** A pending (not yet sent) insert for this record, if any. */
function pendingInsert(recordKey: string): { seq: number; item: PushItem } | null {
  const r = db.getFirstSync<{ seq: number; body: string }>(
    "select seq, body from outbox where record_key = ? and op = 'insert' and state = 'pending' order by seq limit 1",
    recordKey,
  );
  return r ? { seq: r.seq, item: JSON.parse(r.body) as PushItem } : null;
}

export function outboxCounts(): { pending: number; rejected: number; uploads: number } {
  const r = db.getFirstSync<{ pending: number; rejected: number }>(
    "select sum(state = 'pending') as pending, sum(state = 'rejected') as rejected from outbox",
  );
  const u = db.getFirstSync<{ n: number }>("select count(*) as n from uploads");
  return { pending: r?.pending ?? 0, rejected: r?.rejected ?? 0, uploads: u?.n ?? 0 };
}

export type RejectedItem = { seq: number; item: PushItem; error: { code: string; message: string; fields?: Record<string, string> } | null; record_key: string | null };

export function rejectedItems(): RejectedItem[] {
  return db
    .getAllSync<{ seq: number; body: string; last_error: string | null; record_key: string | null }>(
      "select seq, body, last_error, record_key from outbox where state = 'rejected' order by seq",
    )
    .map((r) => ({ seq: r.seq, item: JSON.parse(r.body) as PushItem, error: parse(r.last_error, null), record_key: r.record_key }));
}

export function retryItem(seq: number) {
  db.runSync("update outbox set state = 'pending', attempts = 0, last_error = null where seq = ?", seq);
  emitChange();
}

/**
 * Discards a rejected change. A record that never reached the server is
 * removed from the phone with it (and anything queued for it).
 */
export function discardItem(seq: number) {
  const r = db.getFirstSync<{ op: string; record_key: string | null; table_name: string; item_id: string }>(
    "select op, record_key, table_name, item_id from outbox where seq = ?",
    seq,
  );
  if (!r) return;
  db.withTransactionSync(() => {
    db.runSync("delete from outbox where seq = ?", seq);
    db.runSync("delete from uploads where item_id = ?", r.item_id);
    if (r.op === "insert" && r.record_key) {
      if (r.table_name === "farmers") db.runSync("delete from farmers where key = ? and server_id is null", r.record_key);
      if (r.table_name === "farm_plots") db.runSync("delete from farms where key = ? and server_id is null", r.record_key);
      if (r.table_name === "survey_responses") db.runSync("delete from responses where client_uuid = ? and server_id is null", r.record_key);
      if (r.table_name === "soil_samples") db.runSync("delete from samples where key = ? and server_id is null", r.record_key);
      if (r.table_name === "pest_scans") db.runSync("delete from scans where client_uuid = ? and server_id is null", r.record_key);
      if (RECORD_TABLES.includes(r.table_name)) db.runSync("delete from records where key = ? and server_id is null", r.record_key);
    }
    if (r.record_key) markSynced(r.table_name, r.record_key);
  });
  emitChange();
}

/** Clears the pending flag when no outbox item for the record is left. */
export function markSynced(table: string, key: string) {
  const left = db.getFirstSync<{ n: number }>("select count(*) as n from outbox where record_key = ?", key)?.n ?? 0;
  if (left > 0) return;
  if (table === "farmers") db.runSync("update farmers set pending = 0 where key = ?", key);
  if (table === "farm_plots") db.runSync("update farms set pending = 0 where key = ?", key);
  if (table === "survey_responses") db.runSync("update responses set pending = 0 where client_uuid = ?", key);
  if (table === "soil_samples") db.runSync("update samples set pending = 0 where key = ?", key);
  if (table === "pest_scans") db.runSync("update scans set pending = 0 where client_uuid = ?", key);
  if (RECORD_TABLES.includes(table)) db.runSync("update records set pending = 0 where key = ?", key);
}

/** Outbox tables stored in the local records table. */
export const RECORD_TABLES: string[] = ["farm_activities", "farm_expenses", "harvests"];

export function notices(): { id: number; message: string; created_at: string }[] {
  return db.getAllSync("select id, message, created_at from notices order by id desc limit 50");
}
export function clearNotices() {
  db.runSync("delete from notices");
  emitChange();
}

// Uploads --------------------------------------------------------------------
/** Queue a photo; it is uploaded once its item has synced (and its path is known). */
export function queueUpload(opts: { itemId: string; localUri: string; bucket?: string; path?: string; contentType?: string }) {
  db.runSync(
    "insert into uploads (id, item_id, bucket, path, local_uri, content_type, created_at) values (?, ?, ?, ?, ?, ?, ?)",
    newId(),
    opts.itemId,
    opts.bucket ?? null,
    opts.path ?? null,
    opts.localUri,
    opts.contentType ?? "image/jpeg",
    now(),
  );
}

// Farmers --------------------------------------------------------------------
const toFarmer = (r: Row): LocalFarmer => ({ ...(JSON.parse(r.data) as PullFarmer & { photo_local?: string }), key: r.key, pending: r.pending === 1 });

export function listFarmers(q = ""): LocalFarmer[] {
  const term = `%${q.trim()}%`;
  return db
    .getAllSync<Row>(
      `select key, data, pending, server_id, client_uuid from farmers
       where full_name like ? or json_extract(data, '$.farmer_code') like ? or json_extract(data, '$.phone') like ?
       order by full_name collate nocase limit 500`,
      term,
      term,
      term,
    )
    .map(toFarmer);
}

export function getFarmer(key: string): LocalFarmer | null {
  const r = db.getFirstSync<Row>("select key, data, pending, server_id, client_uuid from farmers where key = ? or server_id = ?", key, key);
  return r ? toFarmer(r) : null;
}

export type FarmerInput = Omit<FarmerPayload, "has_photo"> & { village_name?: string | null };

/** Register or edit a farmer on the phone; queued for sync. */
export function saveFarmer(input: FarmerInput, opts: { key?: string; photoUri?: string | null }): string {
  const existing = opts.key ? getFarmer(opts.key) : null;
  const key = existing?.key ?? newId();
  const { village_name, ...payload } = input;
  db.withTransactionSync(() => {
    const data: Partial<LocalFarmer> = {
      ...(existing ?? { id: "", client_uuid: key, farmer_code: "", status: "active", photo_path: null }),
      ...payload,
      phone: payload.phone ?? null,
      village_name: village_name ?? null,
      crops: payload.crops ?? [],
      photo_local: opts.photoUri ?? existing?.photo_local ?? null,
      updated_at: existing?.updated_at ?? now(),
    };
    db.runSync(
      `insert into farmers (key, server_id, client_uuid, full_name, village_name, data, updated_at, pending)
       values (?, ?, ?, ?, ?, ?, ?, 1)
       on conflict (key) do update set full_name = excluded.full_name, village_name = excluded.village_name, data = excluded.data, pending = 1`,
      key,
      existing?.id || null,
      existing ? existing.client_uuid : key,
      input.full_name,
      village_name ?? null,
      JSON.stringify(data),
      data.updated_at ?? null,
    );

    const hasPhoto = Boolean(opts.photoUri);
    const insert = pendingInsert(key);
    let itemId: string;
    if (!existing) {
      itemId = enqueue({ table: "farmers", op: "insert", client_uuid: key, payload: { ...payload, has_photo: hasPhoto } }, key);
    } else if (insert) {
      const folded = foldIntoInsert(insert.item, { ...payload, ...(hasPhoto ? { has_photo: true } : {}) });
      db.runSync("update outbox set body = ? where seq = ?", JSON.stringify(folded), insert.seq);
      itemId = insert.item.item_id;
    } else {
      itemId = enqueue(
        {
          table: "farmers",
          op: "update",
          target: existing.id ? { id: existing.id } : { client_uuid: existing.client_uuid ?? key },
          base_updated_at: existing.updated_at,
          payload: { ...payload, ...(hasPhoto ? { has_photo: true } : {}) },
        },
        key,
      );
    }
    if (opts.photoUri) {
      db.runSync("delete from uploads where item_id = ?", itemId);
      queueUpload({ itemId, localUri: opts.photoUri });
    }
  });
  emitChange();
  return key;
}

// Farms ----------------------------------------------------------------------
const toFarm = (r: Row & { farmer_key: string }): LocalFarm => ({
  ...(JSON.parse(r.data) as PullFarm & { photos_local?: string[] }),
  key: r.key,
  farmer_key: r.farmer_key,
  pending: r.pending === 1,
});

export function listFarms(farmerKey: string): LocalFarm[] {
  return db
    .getAllSync<Row & { farmer_key: string }>(
      "select key, data, pending, server_id, client_uuid, farmer_key from farms where farmer_key = ? order by rowid",
      farmerKey,
    )
    .map(toFarm);
}

export function getFarm(key: string): LocalFarm | null {
  const r = db.getFirstSync<Row & { farmer_key: string }>(
    "select key, data, pending, server_id, client_uuid, farmer_key from farms where key = ? or server_id = ?",
    key,
    key,
  );
  return r ? toFarm(r) : null;
}

export const refTo = (rec: { id?: string | null; client_uuid?: string | null; key: string }) =>
  rec.id ? { id: rec.id } : { client_uuid: rec.client_uuid ?? rec.key };

export function saveFarm(input: Omit<FarmPayload, "farmer">, opts: { farmerKey: string; key?: string }): string {
  const farmer = getFarmer(opts.farmerKey);
  if (!farmer) throw new Error("Farmer not found on this phone");
  const existing = opts.key ? getFarm(opts.key) : null;
  const key = existing?.key ?? newId();
  db.withTransactionSync(() => {
    const data = {
      ...(existing ?? { id: "", client_uuid: key, farm_code: "", farmer_id: farmer.id, boundary_area_ha: null }),
      ...input,
      updated_at: existing?.updated_at ?? now(),
    };
    db.runSync(
      `insert into farms (key, server_id, client_uuid, farmer_key, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, 1)
       on conflict (key) do update set data = excluded.data, pending = 1`,
      key,
      existing?.id || null,
      existing ? existing.client_uuid : key,
      farmer.key,
      JSON.stringify(data),
      data.updated_at,
    );
    const insert = pendingInsert(key);
    if (!existing) {
      enqueue({ table: "farm_plots", op: "insert", client_uuid: key, payload: { ...input, farmer: refTo(farmer) } }, key);
    } else if (insert) {
      db.runSync("update outbox set body = ? where seq = ?", JSON.stringify(foldIntoInsert(insert.item, input)), insert.seq);
    } else {
      enqueue(
        { table: "farm_plots", op: "update", target: refTo(existing), base_updated_at: existing.updated_at, payload: input },
        key,
      );
    }
  });
  emitChange();
  return key;
}

export function addFarmPhoto(farmKey: string, localUri: string, gps: { lat: number; lng: number } | null) {
  const farm = getFarm(farmKey);
  if (!farm) return;
  const clientUuid = newId();
  db.withTransactionSync(() => {
    const itemId = enqueue(
      {
        table: "farm_photos",
        op: "insert",
        client_uuid: clientUuid,
        payload: { farm: refTo(farm), lat: gps?.lat ?? null, lng: gps?.lng ?? null, taken_at: now() },
      },
      clientUuid,
    );
    queueUpload({ itemId, localUri });
    const photos = [...(farm.photos_local ?? []), localUri];
    const { key: _k, farmer_key: _f, pending: _p, ...rest } = farm;
    db.runSync("update farms set data = ? where key = ?", JSON.stringify({ ...rest, photos_local: photos }), farm.key);
  });
  emitChange();
}

// Assignments and surveys -------------------------------------------------------
export function listAssignments(): PullAssignment[] {
  return db
    .getAllSync<{ data: string }>(
      "select data from assignments where status in ('pending', 'in_progress', 'completed') order by status = 'completed', due_on is null, due_on",
    )
    .map((r) => JSON.parse(r.data) as PullAssignment);
}

/** Officer marks a farm visit done (survey assignments advance on the server as responses arrive). */
export function setAssignmentStatus(id: string, status: "in_progress" | "completed") {
  const a = getAssignment(id);
  if (!a) return;
  db.withTransactionSync(() => {
    db.runSync("update assignments set status = ?, data = ? where id = ?", status, JSON.stringify({ ...a, status }), id);
    enqueue({ table: "survey_assignments", op: "status", target: { id }, status }, id);
  });
  emitChange();
}

export function getAssignment(id: string): PullAssignment | null {
  const r = db.getFirstSync<{ data: string }>("select data from assignments where id = ?", id);
  return r ? (JSON.parse(r.data) as PullAssignment) : null;
}

export function getVersion(versionId: string): PullSurvey | null {
  const r = db.getFirstSync<{ data: string }>("select data from survey_versions where version_id = ?", versionId);
  return r ? (JSON.parse(r.data) as PullSurvey) : null;
}

/** The newest version of a survey available on the phone. */
export function currentVersion(surveyId: string): PullSurvey | null {
  const rows = db.getAllSync<{ data: string }>("select data from survey_versions where survey_id = ?", surveyId).map((r) => JSON.parse(r.data) as PullSurvey);
  return rows.sort((a, b) => b.version - a.version)[0] ?? null;
}

export function listSurveys(): PullSurvey[] {
  const all = db.getAllSync<{ data: string }>("select data from survey_versions").map((r) => JSON.parse(r.data) as PullSurvey);
  const latest = new Map<string, PullSurvey>();
  for (const s of all) if (!latest.has(s.survey_id) || latest.get(s.survey_id)!.version < s.version) latest.set(s.survey_id, s);
  return [...latest.values()].filter((s) => s.status === "published").sort((a, b) => a.title.localeCompare(b.title));
}

// Responses ------------------------------------------------------------------
type ResponseRow = { client_uuid: string; server_id: string | null; data: string; validation_status: string; review_note: string | null; pending: number };
const toResponse = (r: ResponseRow): LocalResponse => ({
  ...(JSON.parse(r.data) as LocalResponse),
  client_uuid: r.client_uuid,
  server_id: r.server_id,
  validation_status: r.validation_status as LocalResponse["validation_status"],
  review_note: r.review_note,
  pending: r.pending === 1,
});

export function listResponses(filter: { assignmentId?: string; farmerKey?: string; status?: string } = {}): LocalResponse[] {
  const where: string[] = [];
  const params: string[] = [];
  if (filter.assignmentId) (where.push("assignment_id = ?"), params.push(filter.assignmentId));
  if (filter.farmerKey) (where.push("farmer_key = ?"), params.push(filter.farmerKey));
  if (filter.status) (where.push("validation_status = ?"), params.push(filter.status));
  return db
    .getAllSync<ResponseRow>(
      `select client_uuid, server_id, data, validation_status, review_note, pending from responses
       ${where.length ? `where ${where.join(" and ")}` : ""} order by updated_at desc limit 300`,
      ...params,
    )
    .map(toResponse);
}

export function getResponse(clientUuid: string): LocalResponse | null {
  const r = db.getFirstSync<ResponseRow>(
    "select client_uuid, server_id, data, validation_status, review_note, pending from responses where client_uuid = ?",
    clientUuid,
  );
  return r ? toResponse(r) : null;
}

export type ResponseDraft = Omit<LocalResponse, "server_id" | "validation_status" | "review_note" | "pending" | "submitted_at">;

/**
 * Saves a completed response (new or corrected) and queues it with its media.
 * `media` maps question id to the local file of a photo or signature.
 */
export function saveResponse(
  draft: ResponseDraft,
  media: Record<string, { uri: string; contentType: string; path: string }>,
  files: { uri: string; contentType: string; path: string }[] = [],
) {
  const existing = getResponse(draft.client_uuid);
  const farmer = draft.farmer_key ? getFarmer(draft.farmer_key) : null;
  const farm = draft.farm_key ? getFarm(draft.farm_key) : null;
  const submittedAt = now();
  db.withTransactionSync(() => {
    const local: LocalResponse = {
      ...draft,
      server_id: existing?.server_id ?? null,
      validation_status: existing?.validation_status === "needs_correction" ? "needs_correction" : "pending",
      review_note: existing?.review_note ?? null,
      submitted_at: existing?.submitted_at ?? submittedAt,
      pending: true,
    };
    db.runSync(
      `insert into responses (client_uuid, server_id, survey_id, version_id, assignment_id, farmer_key, validation_status, review_note, data, updated_at, pending)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       on conflict (client_uuid) do update set data = excluded.data, updated_at = excluded.updated_at, pending = 1`,
      draft.client_uuid,
      local.server_id,
      draft.survey_id,
      draft.version_id,
      draft.assignment_id,
      draft.farmer_key,
      local.validation_status,
      local.review_note,
      JSON.stringify(local),
      submittedAt,
    );

    const payload: ResponsePayload = {
      version_id: draft.version_id,
      assignment_id: draft.assignment_id,
      farmer: farmer ? refTo(farmer) : null,
      farm: farm ? refTo(farm) : null,
      answers: draft.answers as Record<string, unknown>,
      lat: draft.lat,
      lng: draft.lng,
      gps_accuracy_m: draft.gps_accuracy_m,
      started_at: draft.started_at,
      submitted_at: submittedAt,
      attachments: draft.attachments ?? [],
    };
    const insert = pendingInsert(draft.client_uuid);
    let itemId: string;
    if (!existing || (insert && !existing.server_id)) {
      if (insert) {
        db.runSync("update outbox set body = ? where seq = ?", JSON.stringify(foldIntoInsert(insert.item, payload)), insert.seq);
        itemId = insert.item.item_id;
      } else {
        itemId = enqueue({ table: "survey_responses", op: "insert", client_uuid: draft.client_uuid, payload }, draft.client_uuid);
      }
    } else {
      itemId = enqueue(
        {
          table: "survey_responses",
          op: "update",
          target: { client_uuid: draft.client_uuid },
          payload: { answers: payload.answers, lat: payload.lat, lng: payload.lng, gps_accuracy_m: payload.gps_accuracy_m, attachments: payload.attachments },
        },
        draft.client_uuid,
      );
    }
    for (const m of Object.values(media)) {
      db.runSync("delete from uploads where path = ?", m.path);
      queueUpload({ itemId, localUri: m.uri, bucket: "survey-media", path: m.path, contentType: m.contentType });
    }
    for (const f of files) {
      db.runSync("delete from uploads where path = ?", f.path);
      queueUpload({ itemId, localUri: f.uri, bucket: "survey-attachments", path: f.path, contentType: f.contentType });
    }
  });
  emitChange();
}

// Reference ------------------------------------------------------------------
export function getReference<K extends keyof PullReference>(name: K): PullReference[K] | null {
  const r = db.getFirstSync<{ data: string }>("select data from reference where name = ?", name);
  return r ? (JSON.parse(r.data) as PullReference[K]) : null;
}

export function districtsOf(regionId: number | null) {
  return (getReference("districts") ?? []).filter((d) => d.region_id === regionId);
}
export function wardsOf(districtId: number | null) {
  return (getReference("wards") ?? []).filter((w) => w.district_id === districtId);
}
export function villagesOf(wardId: number | null) {
  return (getReference("villages") ?? []).filter((v) => v.ward_id === wardId);
}

export type { Row as RepoRow };
export { now as nowIso };
