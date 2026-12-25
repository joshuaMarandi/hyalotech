import { File } from "expo-file-system";
import { db, getMeta, parse, setMeta } from "./db";
import { env } from "./env";
import { translate, storedLocale } from "../i18n";
import { emitChange, markSynced, newId } from "./repo";
import { markDiagnosed, scansToDiagnose } from "./repo-soil";
import { rescheduleReminders } from "./reminders";
import { supabase } from "./supabase";
import { interpret, keysToRemove, planBatch, shouldPullAgain, type OutboxRow } from "./sync-engine";
import { SYNC_PROTOCOL_VERSION, type PullPayload, type PushItem, type PushResponse } from "./shared/sync-contract";

/** "maintenance": the server is in maintenance mode; the outbox waits. */
export type SyncErrorKind = "offline" | "auth" | "server" | "config" | "maintenance";

export class SyncError extends Error {
  readonly kind: SyncErrorKind;
  constructor(kind: SyncErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

function deviceId(): string {
  let id = getMeta("device_id");
  if (!id) {
    id = newId();
    setMeta("device_id", id);
  }
  return id;
}

async function token(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new SyncError("auth", "Not signed in");
  return data.session.access_token;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (!env.apiUrl) throw new SyncError("config", "EXPO_PUBLIC_API_URL is not set");
  let res: Response;
  try {
    res = await fetch(`${env.apiUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${await token()}`, ...(init?.headers ?? {}) },
    });
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError("offline", "No connection to the server");
  }
  if (res.status === 401) throw new SyncError("auth", "Session expired");
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (res.status === 503 && body?.error?.code === "maintenance") throw new SyncError("maintenance", body.error.message ?? "Maintenance");
    throw new SyncError("server", body?.error?.message ?? `Server error ${res.status}`);
  }
  return (await res.json()) as T;
}

// Push -----------------------------------------------------------------------
function loadOutbox(): OutboxRow[] {
  return db
    .getAllSync<{ seq: number; item_id: string; table_name: string; op: string; record_key: string | null; body: string; state: string; attempts: number }>(
      "select seq, item_id, table_name, op, record_key, body, state, attempts from outbox order by seq",
    )
    .map((r) => ({
      seq: r.seq,
      item_id: r.item_id,
      table_name: r.table_name as OutboxRow["table_name"],
      op: r.op as OutboxRow["op"],
      record_key: r.record_key,
      item: JSON.parse(r.body) as PushItem,
      state: r.state as OutboxRow["state"],
      attempts: r.attempts,
    }));
}

const LOCAL_TABLE: Partial<Record<PushItem["table"], { table: string; keyCol: string }>> = {
  farmers: { table: "farmers", keyCol: "key" },
  farm_plots: { table: "farms", keyCol: "key" },
  survey_responses: { table: "responses", keyCol: "client_uuid" },
  soil_samples: { table: "samples", keyCol: "key" },
  pest_scans: { table: "scans", keyCol: "client_uuid" },
  farm_activities: { table: "records", keyCol: "key" },
  farm_expenses: { table: "records", keyCol: "key" },
  harvests: { table: "records", keyCol: "key" },
};

const CODE_FIELD: Partial<Record<PushItem["table"], string>> = {
  farmers: "farmer_code",
  farm_plots: "farm_code",
  soil_samples: "sample_code",
  pest_scans: "scan_code",
};

/** Records the server id and human code on the local record after an insert. */
function adoptServerId(row: OutboxRow, serverId: string | undefined, code: string | undefined) {
  const t = LOCAL_TABLE[row.table_name];
  if (!t || !row.record_key || !serverId) return;
  const current = db.getFirstSync<{ data: string }>(`select data from ${t.table} where ${t.keyCol} = ?`, row.record_key);
  if (!current) return;
  const data = parse<Record<string, unknown>>(current.data, {});
  data.id = serverId;
  const codeField = CODE_FIELD[row.table_name];
  if (code && codeField) data[codeField] = code;
  db.runSync(`update ${t.table} set server_id = ?, data = ? where ${t.keyCol} = ?`, serverId, JSON.stringify(data), row.record_key);
  // Children queued with a client_uuid reference keep working: the server resolves it.
}

async function pushOnce(): Promise<{ sent: number; progressed: boolean }> {
  const batch = planBatch(loadOutbox());
  if (batch.length === 0) return { sent: 0, progressed: false };
  const response = await api<PushResponse>("/api/v1/sync/push", {
    method: "POST",
    body: JSON.stringify({ protocol: SYNC_PROTOCOL_VERSION, device_id: deviceId(), items: batch.map((r) => r.item) }),
  });
  const byId = new Map(response.results.map((r) => [r.item_id, r]));
  const rejectedKeys = new Set(
    db.getAllSync<{ record_key: string }>("select record_key from outbox where state = 'rejected' and op = 'insert' and record_key is not null").map((r) => r.record_key),
  );
  let progressed = false;
  const locale = storedLocale();

  db.withTransactionSync(() => {
    for (const row of batch) {
      const outcome = interpret(row, byId.get(row.item_id), rejectedKeys);
      if (outcome.kind === "done") {
        progressed = true;
        db.runSync("delete from outbox where seq = ?", row.seq);
        if (row.op === "insert") adoptServerId(row, outcome.serverId, outcome.code);
        // Photos of this item can go now; the server may have chosen the path.
        if (outcome.upload) {
          db.runSync("update uploads set bucket = ?, path = ?, state = 'ready' where item_id = ?", outcome.upload.bucket, outcome.upload.path, row.item_id);
        }
        db.runSync("update uploads set state = 'ready' where item_id = ? and path is not null", row.item_id);
        if (outcome.conflict) {
          db.runSync(
            "insert into notices (table_name, record_key, message, created_at) values (?, ?, ?, ?)",
            row.table_name,
            row.record_key,
            translate(locale, "sync.conflictNotice", { what: translate(locale, `sync.tables.${row.table_name}`) }),
            new Date().toISOString(),
          );
        }
        if (row.record_key) markSynced(row.table_name, row.record_key);
      } else if (outcome.kind === "retry") {
        db.runSync("update outbox set attempts = attempts + 1, last_error = ? where seq = ?", JSON.stringify({ code: "retry", message: outcome.message }), row.seq);
      } else {
        progressed = true;
        db.runSync(
          "update outbox set state = 'rejected', attempts = attempts + 1, last_error = ? where seq = ?",
          JSON.stringify({ code: outcome.code, message: outcome.message, fields: outcome.fields }),
          row.seq,
        );
        if (row.op === "insert" && row.record_key) rejectedKeys.add(row.record_key);
      }
    }
  });
  emitChange();
  return { sent: batch.length, progressed };
}

// Uploads --------------------------------------------------------------------
async function uploadReady(): Promise<number> {
  const rows = db.getAllSync<{ id: string; bucket: string; path: string; local_uri: string; content_type: string; attempts: number }>(
    "select id, bucket, path, local_uri, content_type, attempts from uploads where state = 'ready' and bucket is not null and path is not null order by created_at limit 20",
  );
  let done = 0;
  for (const u of rows) {
    const file = new File(u.local_uri);
    if (!file.exists) {
      db.runSync("delete from uploads where id = ?", u.id);
      continue;
    }
    const bytes = await file.bytes();
    const { error } = await supabase.storage.from(u.bucket).upload(u.path, bytes, { contentType: u.content_type, upsert: true });
    if (error) {
      db.runSync("update uploads set attempts = attempts + 1, last_error = ? where id = ?", error.message, u.id);
      if (/network|fetch/i.test(error.message)) throw new SyncError("offline", error.message);
    } else {
      db.runSync("delete from uploads where id = ?", u.id);
      done++;
    }
  }
  if (rows.length) emitChange();
  return done;
}

// Pull -----------------------------------------------------------------------
function localKeyFor(table: "farmers" | "farms", serverId: string, clientUuid: string | null): { key: string; pending: number; data: string } | null {
  return (
    db.getFirstSync<{ key: string; pending: number; data: string }>(
      `select key, pending, data from ${table} where server_id = ? or (client_uuid is not null and client_uuid = ?)`,
      serverId,
      clientUuid ?? "",
    ) ?? null
  );
}

function mergePull(p: PullPayload) {
  db.withTransactionSync(() => {
    for (const f of p.farmers) {
      const existing = localKeyFor("farmers", f.id, f.client_uuid);
      if (existing?.pending) continue; // local changes win until they are pushed
      const keep = parse<{ photo_local?: string }>(existing?.data, {});
      const key = existing?.key ?? f.id;
      db.runSync(
        `insert into farmers (key, server_id, client_uuid, full_name, village_name, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, ?, 0)
         on conflict (key) do update set server_id = excluded.server_id, full_name = excluded.full_name, village_name = excluded.village_name, data = excluded.data, updated_at = excluded.updated_at`,
        key,
        f.id,
        f.client_uuid,
        f.full_name,
        f.village_name,
        JSON.stringify({ ...f, photo_local: keep.photo_local ?? null }),
        f.updated_at,
      );
    }
    for (const f of p.farms) {
      const existing = localKeyFor("farms", f.id, f.client_uuid);
      if (existing?.pending) continue;
      const keep = parse<{ photos_local?: string[] }>(existing?.data, {});
      const farmerKey = db.getFirstSync<{ key: string }>("select key from farmers where server_id = ?", f.farmer_id)?.key ?? f.farmer_id;
      db.runSync(
        `insert into farms (key, server_id, client_uuid, farmer_key, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, 0)
         on conflict (key) do update set server_id = excluded.server_id, farmer_key = excluded.farmer_key, data = excluded.data, updated_at = excluded.updated_at`,
        existing?.key ?? f.id,
        f.id,
        f.client_uuid,
        farmerKey,
        JSON.stringify({ ...f, photos_local: keep.photos_local ?? [] }),
        f.updated_at,
      );
    }
    const removeFarmers = keysToRemove(db.getAllSync("select key, server_id, pending from farmers"), p.farmer_ids);
    for (const k of removeFarmers) db.runSync("delete from farmers where key = ?", k);
    const removeFarms = keysToRemove(db.getAllSync("select key, server_id, pending from farms"), p.farm_ids);
    for (const k of removeFarms) db.runSync("delete from farms where key = ?", k);

    for (const a of p.assignments) {
      if (a.status === "cancelled") db.runSync("delete from assignments where id = ?", a.id);
      else
        db.runSync(
          "insert into assignments (id, status, due_on, data) values (?, ?, ?, ?) on conflict (id) do update set status = excluded.status, due_on = excluded.due_on, data = excluded.data",
          a.id,
          a.status,
          a.due_on,
          JSON.stringify(a),
        );
    }

    // Survey versions arrive in full: keep only those sent, plus any a local response still needs.
    const keepVersions = new Set(p.surveys.map((s) => s.version_id));
    for (const r of db.getAllSync<{ version_id: string }>("select distinct version_id from responses where pending = 1")) keepVersions.add(r.version_id);
    for (const r of db.getAllSync<{ version_id: string }>("select version_id from survey_versions")) {
      if (!keepVersions.has(r.version_id)) db.runSync("delete from survey_versions where version_id = ?", r.version_id);
    }
    for (const s of p.surveys) {
      db.runSync(
        "insert into survey_versions (version_id, survey_id, data) values (?, ?, ?) on conflict (version_id) do update set data = excluded.data",
        s.version_id,
        s.survey_id,
        JSON.stringify(s),
      );
    }

    for (const r of p.responses) {
      const local = db.getFirstSync<{ data: string; pending: number }>("select data, pending from responses where client_uuid = ?", r.client_uuid);
      if (local?.pending) continue;
      const prev = parse<Record<string, unknown>>(local?.data, {});
      const farmerKey = r.farmer_id ? (db.getFirstSync<{ key: string }>("select key from farmers where server_id = ?", r.farmer_id)?.key ?? r.farmer_id) : null;
      const data = {
        ...prev,
        client_uuid: r.client_uuid,
        survey_id: r.survey_id,
        version_id: r.version_id,
        assignment_id: r.assignment_id,
        farmer_key: farmerKey,
        answers: r.answers,
        attachments: r.attachments ?? [],
        submitted_at: r.submitted_at,
      };
      db.runSync(
        `insert into responses (client_uuid, server_id, survey_id, version_id, assignment_id, farmer_key, validation_status, review_note, data, updated_at, pending)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
         on conflict (client_uuid) do update set server_id = excluded.server_id, validation_status = excluded.validation_status,
           review_note = excluded.review_note, data = excluded.data, updated_at = excluded.updated_at`,
        r.client_uuid,
        r.id,
        r.survey_id,
        r.version_id,
        r.assignment_id,
        farmerKey,
        r.validation_status,
        r.review_note,
        JSON.stringify(data),
        r.updated_at,
      );
    }

    const farmerKeyOf = (id: string) => db.getFirstSync<{ key: string }>("select key from farmers where server_id = ?", id)?.key ?? id;
    const farmKeyOf = (id: string) => db.getFirstSync<{ key: string }>("select key from farms where server_id = ?", id)?.key ?? id;

    for (const sm of p.samples ?? []) {
      const local = db.getFirstSync<{ key: string; pending: number; data: string }>(
        "select key, pending, data from samples where server_id = ? or (client_uuid is not null and client_uuid = ?)",
        sm.id,
        sm.client_uuid ?? "",
      );
      if (local?.pending) continue;
      const keep = parse<{ photo_local?: string | null; notes?: string | null }>(local?.data, {});
      const key = local?.key ?? sm.id;
      const farmKey = farmKeyOf(sm.farm_id);
      const farmerKey = farmerKeyOf(sm.farmer_id);
      db.runSync(
        `insert into samples (key, server_id, client_uuid, farm_key, farmer_key, status, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, ?, ?, 0)
         on conflict (key) do update set server_id = excluded.server_id, farm_key = excluded.farm_key, farmer_key = excluded.farmer_key,
           status = excluded.status, data = excluded.data, updated_at = excluded.updated_at`,
        key,
        sm.id,
        sm.client_uuid,
        farmKey,
        farmerKey,
        sm.status,
        JSON.stringify({ ...sm, key, farm_key: farmKey, farmer_key: farmerKey, photo_local: keep.photo_local ?? null, notes: keep.notes ?? null }),
        sm.updated_at,
      );
    }

    // Plans: replace changed ones, drop those no longer approved or visible.
    // Calendar ticks still waiting in the outbox are kept over the server copy.
    const pendingTicks = new Map(
      db
        .getAllSync<{ body: string }>("select body from outbox where table_name = 'application_calendar'")
        .map((r) => JSON.parse(r.body) as Extract<PushItem, { table: "application_calendar" }>)
        .map((it) => [it.target.id, it.done ? (it.done_at ?? new Date().toISOString()) : null] as const),
    );
    for (const plan of p.recommendations ?? []) {
      const calendar = plan.calendar.map((c) => (pendingTicks.has(c.id) ? { ...c, done_at: pendingTicks.get(c.id) ?? null } : c));
      db.runSync(
        "insert into plans (id, farmer_id, data, updated_at) values (?, ?, ?, ?) on conflict (id) do update set farmer_id = excluded.farmer_id, data = excluded.data, updated_at = excluded.updated_at",
        plan.id,
        plan.farmer_id,
        JSON.stringify({ ...plan, calendar }),
        plan.updated_at,
      );
    }
    if (p.recommendation_ids) {
      const visible = new Set(p.recommendation_ids);
      for (const r of db.getAllSync<{ id: string }>("select id from plans")) if (!visible.has(r.id)) db.runSync("delete from plans where id = ?", r.id);
    }

    for (const sc of p.scans ?? []) {
      const local = db.getFirstSync<{ pending: number; data: string; diagnose: string }>("select pending, data, diagnose from scans where client_uuid = ?", sc.client_uuid);
      if (local?.pending) continue;
      const keep = parse<{ photo_local?: string | null; photo_item_id?: string | null; notes?: string | null }>(local?.data, {});
      // A scan the server has diagnosed or reviewed needs no request from the phone.
      const diagnose = local?.diagnose === "done" || sc.ai_status !== "pending" ? "done" : "waiting";
      db.runSync(
        `insert into scans (client_uuid, server_id, farmer_key, status, diagnose, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, ?, 0)
         on conflict (client_uuid) do update set server_id = excluded.server_id, farmer_key = excluded.farmer_key, status = excluded.status,
           diagnose = excluded.diagnose, data = excluded.data, updated_at = excluded.updated_at`,
        sc.client_uuid,
        sc.id,
        farmerKeyOf(sc.farmer_id),
        sc.status,
        diagnose,
        JSON.stringify({ ...sc, photo_local: keep.photo_local ?? null, photo_item_id: keep.photo_item_id ?? null, notes: keep.notes ?? null }),
        sc.updated_at,
      );
    }

    // Farm records. A full pull carries all of them, so synced copies not in it go.
    if (p.full) db.runSync("delete from records where pending = 0");
    const putRecord = (kind: string, id: string, clientUuid: string | null, farmerId: string, farmId: string | null, onDate: string, data: object, updatedAt: string) => {
      const local = db.getFirstSync<{ key: string; pending: number }>(
        "select key, pending from records where server_id = ? or (client_uuid is not null and client_uuid = ?)",
        id,
        clientUuid ?? "",
      );
      if (local?.pending) return;
      db.runSync(
        `insert into records (key, server_id, client_uuid, kind, farm_key, farmer_key, on_date, data, updated_at, pending) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
         on conflict (key) do update set server_id = excluded.server_id, farm_key = excluded.farm_key, farmer_key = excluded.farmer_key,
           on_date = excluded.on_date, data = excluded.data, updated_at = excluded.updated_at, pending = 0`,
        local?.key ?? clientUuid ?? id,
        id,
        clientUuid,
        kind,
        farmId ? farmKeyOf(farmId) : null,
        farmerKeyOf(farmerId),
        onDate,
        JSON.stringify(data),
        updatedAt,
      );
    };
    for (const a of p.activities ?? []) putRecord("activity", a.id, a.client_uuid, a.farmer_id, a.farm_id, a.done_on, a, a.updated_at);
    for (const e of p.expenses ?? []) putRecord("expense", e.id, e.client_uuid, e.farmer_id, e.farm_id, e.spent_on, e, e.updated_at);
    for (const h of p.harvests ?? []) putRecord("harvest", h.id, h.client_uuid, h.farmer_id, h.farm_id, h.harvested_on, h, h.updated_at);

    // News arrives in full each time; learning only when it changed.
    if (p.news) {
      db.runSync("delete from news");
      for (const n of p.news) db.runSync("insert into news (id, data) values (?, ?)", n.id, JSON.stringify(n));
    }
    if (p.learning) {
      db.runSync("delete from learning");
      for (const l of p.learning) db.runSync("insert into learning (id, data) values (?, ?)", l.id, JSON.stringify(l));
    }

    if (p.library) {
      db.runSync("delete from library");
      for (const l of p.library) db.runSync("insert into library (code, data) values (?, ?)", l.code, JSON.stringify(l));
    }

    if (p.reference) {
      for (const [name, value] of Object.entries(p.reference)) {
        db.runSync("insert into reference (name, data) values (?, ?) on conflict (name) do update set data = excluded.data", name, JSON.stringify(value));
      }
    }
  });
  emitChange();
}

async function pullAll() {
  let rounds = 0;
  for (;;) {
    rounds++;
    const since = getMeta("pull_since");
    const payload = await api<PullPayload>(`/api/v1/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ""}`);
    mergePull(payload);
    setMeta("pull_since", payload.next_since);
    if (!shouldPullAgain(payload.truncated, rounds)) break;
  }
}

// Diagnosis -------------------------------------------------------------------
type DiagnoseResult = { data: { status: string; ai_status: string; confidence: number | null; candidates: { code: string }[] } };

/** Asks the server to diagnose scans whose photo has been uploaded. */
async function requestDiagnoses(): Promise<void> {
  for (const s of scansToDiagnose().slice(0, 10)) {
    try {
      const r = await api<DiagnoseResult>(`/api/v1/pest-scans/${s.server_id}/diagnose`, { method: "POST", body: "{}" });
      markDiagnosed(s.client_uuid, {
        status: r.data.status,
        ai_status: r.data.ai_status,
        confidence: r.data.confidence,
        top_code: r.data.candidates[0]?.code ?? null,
      });
    } catch (e) {
      if (e instanceof SyncError && (e.kind === "offline" || e.kind === "auth" || e.kind === "maintenance")) throw e;
      // Reviewed already, or the photo is missing: nothing more the phone can do.
      markDiagnosed(s.client_uuid, {});
    }
  }
}

// Runner ---------------------------------------------------------------------
export type SyncReport = { pushed: number; uploaded: number; at: string };

let running: Promise<SyncReport> | null = null;

/** Push, upload photos, pull. Concurrent calls share one run. */
export function runSync(): Promise<SyncReport> {
  if (running) return running;
  running = (async () => {
    let pushed = 0;
    for (let i = 0; i < 20; i++) {
      const { sent, progressed } = await pushOnce();
      pushed += sent;
      if (!sent || !progressed) break;
    }
    const uploaded = await uploadReady();
    await requestDiagnoses();
    await pullAll();
    await rescheduleReminders().catch(() => undefined);
    const at = new Date().toISOString();
    setMeta("last_sync_at", at);
    emitChange();
    return { pushed, uploaded, at };
  })().finally(() => {
    running = null;
  });
  return running;
}

export function lastSyncAt(): string | null {
  return getMeta("last_sync_at");
}
