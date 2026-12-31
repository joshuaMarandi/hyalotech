import { test } from "node:test";
import assert from "node:assert/strict";
import { processPush, type StoreTable, type StoredRow, type SyncStore } from "../src/lib/sync/push.ts";
import type { PushItem } from "../src/lib/sync/contract.ts";

const VERSION = "00000000-0000-4000-8000-0000000000a1";
const definition = {
  sections: [
    {
      id: "s",
      title: "S",
      questions: [
        { id: "size", type: "number", label: "Size", required: true, min: 1 },
        { id: "photo", type: "photo", label: "Photo" },
      ],
    },
  ],
};

/** In-memory store that behaves like the database for the cases tested. */
function memoryStore(opts: { forbidUpdates?: boolean } = {}) {
  const tables: Record<StoreTable, StoredRow[]> = {
    farmers: [],
    farm_plots: [],
    farm_photos: [],
    survey_responses: [],
    soil_samples: [],
    pest_scans: [],
    farm_activities: [],
    farm_expenses: [],
    harvests: [],
  };
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const statusCalls: string[] = [];
  const store: SyncStore = {
    async findByClientUuid(table, c) {
      return tables[table].find((r) => r.client_uuid === c) ?? null;
    },
    async findById(table, id) {
      return tables[table].find((r) => r.id === id) ?? null;
    },
    async insert(table, row) {
      if (table === "farm_plots" && !tables.farmers.some((f) => f.id === row.farmer_id)) {
        return { row: null, error: { code: "42501", message: "new row violates row-level security policy" } };
      }
      const created: StoredRow = { ...row, id: uuid(), updated_at: "2026-12-05T08:00:00.000Z" };
      if (table === "farmers") created.code = `HF-F-${String(tables.farmers.length + 1).padStart(6, "0")}`;
      if (table === "pest_scans") created.code = `HF-P-${String(tables.pest_scans.length + 1).padStart(6, "0")}`;
      if (table === "survey_responses") created.validation_status = "pending";
      tables[table].push(created);
      return { row: created, error: null };
    },
    async update(table, id, patch) {
      if (opts.forbidUpdates) return { row: null, error: null };
      const row = tables[table].find((r) => r.id === id);
      if (!row) return { row: null, error: null };
      Object.assign(row, patch, { updated_at: "2026-12-05T09:00:00.000Z" });
      return { row, error: null };
    },
    async surveyVersion(id) {
      return id === VERSION ? { definition, published: true } : null;
    },
    async setAssignmentStatus(id, status) {
      statusCalls.push(`${id}:${status}`);
      return null;
    },
    async setCalendarDone(id, done) {
      statusCalls.push(`${id}:${done ? "done" : "open"}`);
      return null;
    },
  };
  return { store, tables, statusCalls };
}

const ts = "2026-12-05T07:00:00.000Z";
const F1 = "11111111-1111-4111-8111-111111111111";
const P1 = "22222222-2222-4222-8222-222222222222";
const R1 = "33333333-3333-4333-8333-333333333333";

const farmer = (item_id = "i1"): PushItem => ({
  item_id,
  client_ts: ts,
  table: "farmers",
  op: "insert",
  client_uuid: F1,
  payload: { full_name: "Rehema Mwakyusa", phone: "+255 754 000 111", district_id: 12, crops: ["maize"], has_photo: true },
});

test("an offline farmer and its farm sync in one batch, parent resolved by client_uuid", async () => {
  const { store, tables } = memoryStore();
  const { results } = await processPush(store, [
    farmer(),
    { item_id: "i2", client_ts: ts, table: "farm_plots", op: "insert", client_uuid: P1, payload: { farmer: { client_uuid: F1 }, size_ha: 0.8, crop: "maize" } },
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["applied", "applied"],
  );
  assert.equal(results[0].code, "HF-F-000001");
  assert.equal(tables.farm_plots[0].farmer_id, tables.farmers[0].id);
});

test("the farmer photo gets an upload path under the server id", async () => {
  const { store, tables } = memoryStore();
  const { results } = await processPush(store, [farmer()]);
  assert.deepEqual(results[0].upload, { bucket: "farmer-photos", path: `${tables.farmers[0].id}/${F1}.jpg` });
  assert.equal(tables.farmers[0].photo_path, `${tables.farmers[0].id}/${F1}.jpg`);
});

test("pushing the same insert twice does not create a duplicate", async () => {
  const { store, tables } = memoryStore();
  await processPush(store, [farmer("a")]);
  const { results } = await processPush(store, [farmer("b")]);
  assert.equal(results[0].status, "duplicate");
  assert.equal(results[0].server_id, tables.farmers[0].id);
  assert.equal(tables.farmers.length, 1);
});

test("a child whose parent has not synced is rejected as parent_pending", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "x", client_ts: ts, table: "farm_plots", op: "insert", client_uuid: P1, payload: { farmer: { client_uuid: F1 }, size_ha: 1 } },
  ]);
  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].reject?.code, "parent_pending");
});

test("invalid payloads are rejected with field codes, the rest of the batch continues", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "bad", client_ts: ts, table: "farmers", op: "insert", client_uuid: F1, payload: { full_name: "X", phone: "12" } },
    { ...farmer("good"), client_uuid: "44444444-4444-4444-8444-444444444444" } as PushItem,
  ]);
  assert.equal(results[0].status, "rejected");
  assert.deepEqual(Object.keys(results[0].reject?.fields ?? {}).sort(), ["full_name", "phone"]);
  assert.equal(results[1].status, "applied");
});

test("RLS refusals become forbidden rejections", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "f", client_ts: ts, table: "farm_plots", op: "insert", client_uuid: P1, payload: { farmer: { id: "99999999-9999-4999-8999-999999999999" }, size_ha: 1 } },
  ]);
  assert.equal(results[0].reject?.code, "forbidden");
});

test("an edit of a record changed on the server is applied and reported as a conflict", async () => {
  const { store, tables } = memoryStore();
  await processPush(store, [{ ...farmer(), payload: { full_name: "Rehema Mwakyusa" } } as PushItem]);
  const { results, events } = await processPush(store, [
    {
      item_id: "u",
      client_ts: ts,
      table: "farmers",
      op: "update",
      target: { client_uuid: F1 },
      base_updated_at: "2026-12-05T07:30:00.000Z",
      payload: { phone: "+255 765 222 333" },
    },
  ]);
  assert.equal(results[0].status, "conflict");
  assert.equal(results[0].server_updated_at, "2026-12-05T08:00:00.000Z");
  assert.equal(tables.farmers[0].phone, "+255 765 222 333");
  assert.equal(events[0].result, "conflict");
});

test("an edit based on the latest version is applied without conflict", async () => {
  const { store } = memoryStore();
  await processPush(store, [{ ...farmer(), payload: { full_name: "Rehema Mwakyusa" } } as PushItem]);
  const { results } = await processPush(store, [
    { item_id: "u", client_ts: ts, table: "farmers", op: "update", target: { client_uuid: F1 }, base_updated_at: "2026-12-05T08:00:00.000Z", payload: { language: "en" } },
  ]);
  assert.equal(results[0].status, "applied");
});

test("an update hidden by RLS is rejected, not silently dropped", async () => {
  const { store } = memoryStore({ forbidUpdates: true });
  await processPush(store, [{ ...farmer(), payload: { full_name: "Rehema Mwakyusa" } } as PushItem]);
  const { results } = await processPush(store, [
    { item_id: "u", client_ts: ts, table: "farmers", op: "update", target: { client_uuid: F1 }, payload: { language: "en" } },
  ]);
  assert.equal(results[0].reject?.code, "forbidden");
});

test("survey answers are validated against the published version", async () => {
  const { store, tables } = memoryStore();
  const bad = await processPush(store, [
    { item_id: "r", client_ts: ts, table: "survey_responses", op: "insert", client_uuid: R1, payload: { version_id: VERSION, answers: { size: 0 } } },
  ]);
  assert.equal(bad.results[0].reject?.code, "validation");
  assert.deepEqual(bad.results[0].reject?.fields, { size: "min" });

  const good = await processPush(store, [
    {
      item_id: "r2",
      client_ts: ts,
      table: "survey_responses",
      op: "insert",
      client_uuid: R1,
      payload: { version_id: VERSION, answers: { size: 4, photo: `${R1}/photo.jpg`, junk: 1 } },
    },
  ]);
  assert.equal(good.results[0].status, "applied");
  assert.deepEqual(tables.survey_responses[0].answers, { size: 4, photo: `${R1}/photo.jpg` });
});

test("media answers must point into the response's own folder", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    {
      item_id: "r",
      client_ts: ts,
      table: "survey_responses",
      op: "insert",
      client_uuid: R1,
      payload: { version_id: VERSION, answers: { size: 4, photo: "someone-else/photo.jpg" } },
    },
  ]);
  assert.deepEqual(results[0].reject?.fields, { photo: "type" });
});

test("a validated response cannot be changed from the phone", async () => {
  const { store, tables } = memoryStore();
  await processPush(store, [
    { item_id: "r", client_ts: ts, table: "survey_responses", op: "insert", client_uuid: R1, payload: { version_id: VERSION, answers: { size: 4 } } },
  ]);
  tables.survey_responses[0].validation_status = "valid";
  const { results } = await processPush(store, [
    { item_id: "u", client_ts: ts, table: "survey_responses", op: "update", target: { client_uuid: R1 }, payload: { answers: { size: 5 } } },
  ]);
  assert.equal(results[0].reject?.code, "locked");
});

test("assignment status changes go through the status action", async () => {
  const { store, statusCalls } = memoryStore();
  const A = "55555555-5555-4555-8555-555555555555";
  const { results } = await processPush(store, [
    { item_id: "s", client_ts: ts, table: "survey_assignments", op: "status", target: { id: A }, status: "completed" },
  ]);
  assert.equal(results[0].status, "applied");
  assert.deepEqual(statusCalls, [`${A}:completed`]);
});

test("a soil sample and a pest scan from the field sync with their photo paths", async () => {
  const { store, tables } = memoryStore();
  const S1 = "44444444-4444-4444-8444-444444444444";
  const C1 = "55555555-5555-4555-8555-555555555555";
  const items: PushItem[] = [
    farmer(),
    { item_id: "i2", client_ts: ts, table: "farm_plots", op: "insert", client_uuid: P1, payload: { farmer: { client_uuid: F1 }, size_ha: 1.5 } },
    { item_id: "i3", client_ts: ts, table: "soil_samples", op: "insert", client_uuid: S1, payload: { farm: { client_uuid: P1 }, sampled_on: "2026-12-04", depth_cm: 20, has_photo: true } },
    { item_id: "i4", client_ts: ts, table: "pest_scans", op: "insert", client_uuid: C1, payload: { farmer: { client_uuid: F1 }, crop: "maize", has_photo: true } },
  ];
  const { results } = await processPush(store, items);
  assert.deepEqual(results.map((r) => r.status), ["applied", "applied", "applied", "applied"]);
  assert.deepEqual(results[2].upload, { bucket: "soil-photos", path: `${S1}/site.jpg` });
  assert.equal(tables.soil_samples[0].farm_id, tables.farm_plots[0].id);
  assert.deepEqual(results[3].upload, { bucket: "pest-scans", path: `${C1}/photo.jpg` });
  assert.equal(results[3].code, "HF-P-000001");
  assert.equal(tables.pest_scans[0].farmer_id, tables.farmers[0].id);

  const again = await processPush(store, [items[3]]);
  assert.equal(again.results[0].status, "duplicate");
  assert.equal(tables.pest_scans.length, 1);
});

test("a sample with a bad date is rejected with the field", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "i1", client_ts: ts, table: "soil_samples", op: "insert", client_uuid: R1, payload: { farm: { id: P1 }, sampled_on: "04/12/2026" } },
  ]);
  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].reject?.code, "validation");
  assert.ok(results[0].reject?.fields?.sampled_on);
});

test("calendar ticks go through set_calendar_done", async () => {
  const { store, statusCalls } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "i1", client_ts: ts, table: "application_calendar", op: "done", target: { id: R1 }, done: true, done_at: ts },
  ]);
  assert.equal(results[0].status, "applied");
  assert.deepEqual(statusCalls, [`${R1}:done`]);
});

test("activities, expenses and harvests recorded offline sync once, after their farm", async () => {
  const { store, tables } = memoryStore();
  const A1 = "66666666-6666-4666-8666-666666666666";
  const E1 = "77777777-7777-4777-8777-777777777777";
  const H1 = "88888888-8888-4888-8888-888888888888";
  const items: PushItem[] = [
    farmer(),
    { item_id: "i2", client_ts: ts, table: "farm_plots", op: "insert", client_uuid: P1, payload: { farmer: { client_uuid: F1 }, size_ha: 1.5 } },
    { item_id: "i3", client_ts: ts, table: "farm_activities", op: "insert", client_uuid: A1, payload: { farm: { client_uuid: P1 }, activity_type: "weeding", done_on: "2026-12-04", labour_days: 2 } },
    { item_id: "i4", client_ts: ts, table: "farm_expenses", op: "insert", client_uuid: E1, payload: { farm: { client_uuid: P1 }, category: "labour", amount_tzs: 30000, spent_on: "2026-12-04" } },
    { item_id: "i5", client_ts: ts, table: "harvests", op: "insert", client_uuid: H1, payload: { farm: { client_uuid: P1 }, harvested_on: "2026-12-04", quantity: 12, unit: "bags" } },
  ];
  const { results } = await processPush(store, items);
  assert.deepEqual(results.map((r) => r.status), ["applied", "applied", "applied", "applied", "applied"]);
  const farmId = tables.farm_plots[0].id;
  assert.equal(tables.farm_activities[0].farm_id, farmId);
  assert.equal(tables.farm_expenses[0].farm_id, farmId);
  assert.equal(tables.farm_expenses[0].farmer_id, undefined);
  assert.equal(tables.harvests[0].farm_id, farmId);

  const again = await processPush(store, items.slice(2));
  assert.deepEqual(again.results.map((r) => r.status), ["duplicate", "duplicate", "duplicate"]);
  assert.equal(tables.farm_activities.length, 1);
});

test("a farm record waits for a farm that has not synced, and bad values come back per field", async () => {
  const { store } = memoryStore();
  const { results } = await processPush(store, [
    { item_id: "i1", client_ts: ts, table: "farm_activities", op: "insert", client_uuid: R1, payload: { farm: { client_uuid: P1 }, activity_type: "weeding", done_on: "2026-12-04" } },
    { item_id: "i2", client_ts: ts, table: "farm_activities", op: "insert", client_uuid: F1, payload: { farm: { id: P1 }, activity_type: "fertilizer", done_on: "2026-12-04", quantity: 50 } },
    { item_id: "i3", client_ts: ts, table: "farm_expenses", op: "insert", client_uuid: P1, payload: { category: "seed", amount_tzs: 1000, spent_on: "2026-12-04" } },
  ]);
  assert.equal(results[0].reject?.code, "parent_pending");
  assert.equal(results[1].reject?.code, "validation");
  assert.ok(results[1].reject?.fields?.unit);
  assert.equal(results[2].reject?.code, "validation");
  assert.ok(results[2].reject?.fields?.farmer);
});

test("a farmer's place from the Tanzania Locations API is turned into the app's ids", async () => {
  const { store, tables } = memoryStore();
  const seen: [string, string | null][] = [];
  const item = {
    ...farmer(),
    payload: { full_name: "Rehema Mwakyusa", district_id: null, location: { url: "/regions/mbeya/districts/rungwe/wards/kiwira", street_name: "Ibula" } },
  } as PushItem;
  const { results } = await processPush(store, [item], {
    resolveLocation: async (url, street) => {
      seen.push([url, street]);
      return { region_id: 1, district_id: 2, ward_id: 3, village_id: 4 };
    },
  });
  assert.equal(results[0].status, "applied");
  assert.deepEqual(seen, [["/regions/mbeya/districts/rungwe/wards/kiwira", "Ibula"]]);
  assert.equal(tables.farmers[0].district_id, 2);
  assert.equal(tables.farmers[0].village_id, 4);
  assert.equal("location" in tables.farmers[0], false);
});

test("a farmer waits when the location service does not answer", async () => {
  const { store, tables } = memoryStore();
  const item = { ...farmer(), payload: { full_name: "Rehema Mwakyusa", location: { url: "/regions/mbeya" } } } as PushItem;
  const { results } = await processPush(store, [item], {
    resolveLocation: async () => {
      throw Object.assign(new Error("down"), { code: "unavailable" });
    },
  });
  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].reject?.code, "server_error");
  assert.equal(tables.farmers.length, 0);
});
