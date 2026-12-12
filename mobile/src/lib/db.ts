import * as SQLite from "expo-sqlite";

/**
 * Offline store. Records are kept as JSON documents with the columns needed
 * for lookups. A record created on the phone is keyed by its client_uuid and
 * gets its server id after sync; records from the server are keyed by id.
 *
 * outbox  - push items in creation order, sent by the sync engine
 * uploads - photos waiting for their storage path or for the upload itself
 * notices - edits applied over a newer server copy (last-write-wins), shown once
 */
export const db = SQLite.openDatabaseSync("hyalotech.db");

const MIGRATIONS: string[] = [
  `
  create table if not exists meta (key text primary key, value text not null);
  create table if not exists farmers (
    key text primary key,
    server_id text unique,
    client_uuid text unique,
    full_name text not null,
    village_name text,
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create index if not exists farmers_name on farmers (full_name collate nocase);
  create table if not exists farms (
    key text primary key,
    server_id text unique,
    client_uuid text unique,
    farmer_key text not null,
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create index if not exists farms_farmer on farms (farmer_key);
  create table if not exists assignments (id text primary key, status text not null, due_on text, data text not null);
  create table if not exists survey_versions (version_id text primary key, survey_id text not null, data text not null);
  create table if not exists responses (
    client_uuid text primary key,
    server_id text unique,
    survey_id text not null,
    version_id text not null,
    assignment_id text,
    farmer_key text,
    validation_status text not null default 'pending',
    review_note text,
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create table if not exists reference (name text primary key, data text not null);
  create table if not exists outbox (
    seq integer primary key autoincrement,
    item_id text not null unique,
    table_name text not null,
    op text not null,
    record_key text,
    body text not null,
    state text not null default 'pending',
    attempts integer not null default 0,
    last_error text,
    created_at text not null
  );
  create table if not exists uploads (
    id text primary key,
    item_id text,
    bucket text,
    path text,
    local_uri text not null,
    content_type text not null default 'image/jpeg',
    state text not null default 'waiting',
    attempts integer not null default 0,
    last_error text,
    created_at text not null
  );
  create table if not exists notices (
    id integer primary key autoincrement,
    table_name text not null,
    record_key text,
    message text not null,
    created_at text not null
  );
  `,
  // Phase 4: soil samples, pest scans, approved plans and the pest library.
  `
  create table if not exists samples (
    key text primary key,
    server_id text unique,
    client_uuid text unique,
    farm_key text not null,
    farmer_key text not null,
    status text not null,
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create index if not exists samples_farmer on samples (farmer_key);
  create table if not exists scans (
    client_uuid text primary key,
    server_id text unique,
    farmer_key text not null,
    status text not null,
    diagnose text not null default 'waiting',
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create table if not exists plans (id text primary key, farmer_id text not null, data text not null, updated_at text);
  create table if not exists library (code text primary key, data text not null);
  `,
  // Phase 5 and 6: farm records (activities, expenses, harvests), news and learning.
  `
  create table if not exists records (
    key text primary key,
    server_id text unique,
    client_uuid text unique,
    kind text not null,
    farm_key text,
    farmer_key text not null,
    on_date text not null,
    data text not null,
    updated_at text,
    pending integer not null default 0
  );
  create index if not exists records_farmer on records (farmer_key, on_date desc);
  create table if not exists news (id text primary key, data text not null);
  create table if not exists learning (id text primary key, data text not null);
  `,
];

let migrated = false;

export function migrate() {
  if (migrated) return;
  db.execSync("pragma journal_mode = wal;");
  const row = db.getFirstSync<{ user_version: number }>("pragma user_version");
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.withTransactionSync(() => {
      db.execSync(MIGRATIONS[v]);
      db.execSync(`pragma user_version = ${v + 1}`);
    });
  }
  migrated = true;
}

export function getMeta(key: string): string | null {
  return db.getFirstSync<{ value: string }>("select value from meta where key = ?", key)?.value ?? null;
}

export function setMeta(key: string, value: string | null) {
  if (value === null) db.runSync("delete from meta where key = ?", key);
  else db.runSync("insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value", key, value);
}

/** Removes every local record, e.g. when a different user signs in. */
export function wipeLocalData() {
  db.withTransactionSync(() => {
    for (const t of ["farmers", "farms", "assignments", "survey_versions", "responses", "reference", "outbox", "uploads", "notices", "meta", "samples", "scans", "plans", "library", "records", "news", "learning"]) {
      db.runSync(`delete from ${t}`);
    }
  });
}

export const parse = <T>(json: string | null | undefined, fallback: T): T => {
  if (!json) return fallback;
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};
