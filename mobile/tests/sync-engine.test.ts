/// <reference types="node" />
// Run with: npm test (from mobile/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { foldIntoInsert, interpret, keysToRemove, parentKey, planBatch, shouldPullAgain, statusKey, type OutboxRow } from "../src/lib/sync-engine.ts";
import type { PushItem } from "../src/lib/shared/sync-contract.ts";

const F = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";

const farmerInsert: PushItem = { item_id: "a", client_ts: "t", table: "farmers", op: "insert", client_uuid: F, payload: { full_name: "Asha Mollel" } };
const farmInsert: PushItem = { item_id: "b", client_ts: "t", table: "farm_plots", op: "insert", client_uuid: P, payload: { farmer: { client_uuid: F }, size_ha: 1 } };

const row = (seq: number, item: PushItem, extra: Partial<OutboxRow> = {}): OutboxRow => ({
  seq,
  item_id: item.item_id,
  table_name: item.table,
  op: item.op,
  record_key: "client_uuid" in item ? item.client_uuid : null,
  item,
  state: "pending",
  attempts: 0,
  ...extra,
});

test("batches keep creation order and skip rejected items", () => {
  const plan = planBatch([row(3, farmInsert), row(1, farmerInsert), row(2, { ...farmerInsert, item_id: "x" }, { state: "rejected" })]);
  assert.deepEqual(plan.map((r) => r.seq), [1, 3]);
  assert.equal(planBatch(Array.from({ length: 300 }, (_, i) => row(i, { ...farmerInsert, item_id: String(i) }))).length, 200);
});

test("applied, duplicate and conflict results all complete the item", () => {
  assert.equal(interpret(row(1, farmerInsert), { item_id: "a", status: "applied", server_id: "s1", code: "HF-F-000001" }, new Set()).kind, "done");
  assert.equal(interpret(row(1, farmerInsert), { item_id: "a", status: "duplicate", server_id: "s1" }, new Set()).kind, "done");
  const c = interpret(row(1, farmerInsert), { item_id: "a", status: "conflict", server_id: "s1", server_updated_at: "x" }, new Set());
  assert.ok(c.kind === "done" && c.conflict);
});

test("a child waits for its parent, but fails when the parent was rejected", () => {
  const pending = { item_id: "b", status: "rejected" as const, reject: { code: "parent_pending" as const, message: "wait" } };
  assert.equal(interpret(row(2, farmInsert), pending, new Set()).kind, "retry");
  const blocked = interpret(row(2, farmInsert), pending, new Set([F]));
  assert.ok(blocked.kind === "reject" && blocked.code === "parent_rejected");
});

test("server errors are retried, then need attention", () => {
  const err = { item_id: "a", status: "rejected" as const, reject: { code: "server_error" as const, message: "down" } };
  assert.equal(interpret(row(1, farmerInsert, { attempts: 0 }), err, new Set()).kind, "retry");
  assert.equal(interpret(row(1, farmerInsert, { attempts: 4 }), err, new Set()).kind, "reject");
  assert.equal(interpret(row(1, farmerInsert), undefined, new Set()).kind, "retry");
});

test("validation rejections go to the conflict list with their fields", () => {
  const out = interpret(
    row(1, farmerInsert),
    { item_id: "a", status: "rejected", reject: { code: "validation", message: "bad", fields: { phone: "invalid_string" } } },
    new Set(),
  );
  assert.deepEqual(out, { kind: "reject", code: "validation", message: "bad", fields: { phone: "invalid_string" } });
});

test("records hidden by the server are removed unless they have local changes", () => {
  const local = [
    { key: "k1", server_id: "s1", pending: 0 },
    { key: "k2", server_id: "s2", pending: 0 },
    { key: "k3", server_id: "s3", pending: 1 },
    { key: "k4", server_id: null, pending: 1 },
  ];
  assert.deepEqual(keysToRemove(local, ["s1"]), ["k2"]);
});

test("edits to an unsynced record are folded into its insert", () => {
  const folded = foldIntoInsert(farmerInsert, { phone: "+255 754 000 111" });
  assert.equal(folded.op, "insert");
  assert.deepEqual(folded.op === "insert" && folded.table === "farmers" ? folded.payload : null, { full_name: "Asha Mollel", phone: "+255 754 000 111" });
});

test("truncated pulls continue, but not forever", () => {
  assert.equal(shouldPullAgain(true, 1), true);
  assert.equal(shouldPullAgain(true, 10), false);
  assert.equal(shouldPullAgain(false, 1), false);
});

test("header status: syncing, offline, attention, pending, online", () => {
  assert.equal(statusKey({ online: true, syncing: true, pending: 3, rejected: 0 }), "syncing");
  assert.equal(statusKey({ online: false, syncing: false, pending: 3, rejected: 0 }), "offline");
  assert.equal(statusKey({ online: true, syncing: false, pending: 0, rejected: 1 }), "attention");
  assert.equal(statusKey({ online: true, syncing: false, pending: 2, rejected: 0 }), "pending");
  assert.equal(statusKey({ online: true, syncing: false, pending: 0, rejected: 0 }), "online");
});

test("samples wait for their farm and scans for their farmer when created offline", () => {
  const ts = "2026-12-05T07:00:00.000Z";
  assert.equal(
    parentKey({ item_id: "a", client_ts: ts, table: "soil_samples", op: "insert", client_uuid: "s1", payload: { farm: { client_uuid: "farm-1" }, sampled_on: "2026-12-04" } }),
    "farm-1",
  );
  assert.equal(
    parentKey({ item_id: "b", client_ts: ts, table: "pest_scans", op: "insert", client_uuid: "p1", payload: { farmer: { client_uuid: "farmer-1" }, has_photo: true } }),
    "farmer-1",
  );
  assert.equal(parentKey({ item_id: "c", client_ts: ts, table: "pest_scans", op: "insert", client_uuid: "p2", payload: { farmer: { id: "f" }, has_photo: true } }), null);
});
