/**
 * Applies a mobile push batch. Database access goes through SyncStore so the
 * rules here (idempotency, parent resolution, answer validation, conflict
 * reporting) are unit-tested without a database (tests/sync-push.test.ts).
 */
import { z } from "zod";
import { allQuestions, isMedia, parseDefinition, validateAnswers, type Answers } from "../survey/logic.ts";
import type { PushItem, PushResult, Ref, RejectCode } from "./contract.ts";

export type StoreTable =
  | "farmers"
  | "farm_plots"
  | "farm_photos"
  | "survey_responses"
  | "soil_samples"
  | "pest_scans"
  | "farm_activities"
  | "farm_expenses"
  | "harvests";

export type StoredRow = { id: string; code?: string | null; updated_at?: string | null; [key: string]: unknown };

export type StoreError = { code?: string; message: string };

export type StoreResult = { row: StoredRow | null; error: StoreError | null };

export interface SyncStore {
  /** Row with this client_uuid, if the caller can see it */
  findByClientUuid(table: StoreTable, clientUuid: string): Promise<StoredRow | null>;
  findById(table: StoreTable, id: string): Promise<StoredRow | null>;
  insert(table: StoreTable, row: Record<string, unknown>): Promise<StoreResult>;
  /** row is null when RLS hid the target (nothing updated) */
  update(table: StoreTable, id: string, patch: Record<string, unknown>): Promise<StoreResult>;
  surveyVersion(versionId: string): Promise<{ definition: unknown; published: boolean } | null>;
  setAssignmentStatus(id: string, status: string): Promise<StoreError | null>;
  setCalendarDone(id: string, done: boolean, at: string | null): Promise<StoreError | null>;
}

export type SyncEvent = {
  table_name: string;
  client_uuid: string | null;
  operation: "insert" | "update" | "status";
  result: PushResult["status"];
  error_code: string | null;
  conflict: Record<string, unknown> | null;
  client_ts: string | null;
};

// Payload schemas: the database repeats these checks; failing early gives
// per-field codes the phone can show.
const id = z.string().uuid();
const ref = z.object({ id: id.optional(), client_uuid: id.optional() }).refine((r) => r.id || r.client_uuid, "id or client_uuid required");
const phone = z.string().trim().regex(/^\+?[0-9 ]{9,16}$/);
const nullableInt = z.number().int().positive().nullable().optional();
const lat = z.number().min(-12.5).max(-0.5).nullable().optional();
const lng = z.number().min(29).max(41).nullable().optional();
const polygon = z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.array(z.number()).min(2)).min(4)).min(1) });

const farmerFields = {
  full_name: z.string().trim().min(2).max(120),
  phone: z.union([phone, z.literal(""), z.null()]).optional(),
  gender: z.enum(["female", "male"]).nullable().optional(),
  birth_year: z.number().int().min(1900).max(2100).nullable().optional(),
  region_id: nullableInt,
  district_id: nullableInt,
  ward_id: nullableInt,
  village_id: nullableInt,
  /** The place picked from the Tanzania Locations API; the server turns it into the ids above. */
  location: z.object({ url: z.string().min(9).max(300), street_name: z.string().trim().max(120).nullable().optional() }).nullable().optional(),
  crops: z.array(z.string().regex(/^[a-z_]+$/)).max(30).optional(),
  language: z.enum(["sw", "en"]).optional(),
  has_photo: z.boolean().optional(),
};
const farmerInsert = z.object(farmerFields);
const farmerUpdate = z.object(farmerFields).partial();

const farmFields = {
  farmer: ref.optional(),
  name: z.string().trim().max(120).nullable().optional(),
  crop: z.string().regex(/^[a-z_]+$/).nullable().optional(),
  size_ha: z.number().positive().lt(100000),
  lat,
  lng,
  gps_accuracy_m: z.number().min(0).max(10000).nullable().optional(),
  boundary: polygon.nullable().optional(),
  ownership: z.enum(["owned", "leased", "family", "communal", "other"]).optional(),
  ownership_notes: z.string().trim().max(500).nullable().optional(),
};
const farmInsert = z.object(farmFields).refine((f) => f.farmer, { path: ["farmer"], message: "required" });
const farmUpdate = z.object(farmFields).partial();

const farmPhoto = z.object({
  farm: ref,
  caption: z.string().trim().max(200).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  taken_at: z.string().datetime({ offset: true }).nullable().optional(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const notes = z.string().trim().max(1000).nullable().optional();

const soilSample = z.object({
  farm: ref,
  sampled_on: isoDate,
  depth_cm: z.number().int().min(1).max(200).nullable().optional(),
  lat,
  lng,
  notes,
  has_photo: z.boolean().optional(),
});

const pestScan = z.object({
  farmer: ref,
  farm: ref.nullable().optional(),
  crop: z.string().regex(/^[a-z_]+$/).nullable().optional(),
  lat,
  lng,
  notes,
  has_photo: z.boolean(),
});

const cropCode = z.string().regex(/^[a-z_]+$/).nullable().optional();
const season = z.string().trim().max(20).nullable().optional();

const activity = z
  .object({
    farm: ref,
    activity_type: z.enum(["land_preparation", "planting", "weeding", "fertilizer", "foliar", "spraying", "irrigation", "harvesting", "other"]),
    done_on: isoDate,
    crop: cropCode,
    recommendation_id: id.nullable().optional(),
    calendar_entry_id: id.nullable().optional(),
    product: z.string().trim().max(200).nullable().optional(),
    quantity: z.number().min(0).lt(1e9).nullable().optional(),
    unit: z.enum(["kg", "g", "l", "ml", "bags", "other"]).nullable().optional(),
    area_ha: z.number().positive().lt(100000).nullable().optional(),
    labour_days: z.number().min(0).max(9999).nullable().optional(),
    notes,
  })
  .refine((a) => a.quantity == null || a.unit, { path: ["unit"], message: "required" })
  .refine((a) => !a.calendar_entry_id || a.recommendation_id, { path: ["recommendation_id"], message: "required" });

const expense = z
  .object({
    farmer: ref.nullable().optional(),
    farm: ref.nullable().optional(),
    category: z.enum(["seed", "fertilizer", "pesticide", "labour", "irrigation", "transport", "equipment", "land", "storage", "other"]),
    amount_tzs: z.number().positive().lt(1e12),
    spent_on: isoDate,
    crop: cropCode,
    season,
    description: z.string().trim().max(200).nullable().optional(),
    notes,
  })
  .refine((e) => e.farm || e.farmer, { path: ["farmer"], message: "required" });

const harvest = z.object({
  farm: ref,
  harvested_on: isoDate,
  quantity: z.number().positive().lt(1e9),
  unit: z.enum(["kg", "bags", "tonnes", "crates", "bunches", "pieces", "litres"]),
  crop: cropCode,
  season,
  grade: z.string().trim().max(40).nullable().optional(),
  notes,
});

const responseFields = {
  version_id: id,
  assignment_id: id.nullable().optional(),
  farmer: ref.nullable().optional(),
  farm: ref.nullable().optional(),
  answers: z.record(z.string(), z.unknown()),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  gps_accuracy_m: z.number().min(0).max(100000).nullable().optional(),
  started_at: z.string().datetime({ offset: true }).nullable().optional(),
  submitted_at: z.string().datetime({ offset: true }).nullable().optional(),
  attachments: z
    .array(
      z.object({
        path: z.string().min(3).max(300).refine((v) => !v.includes("..")),
        name: z.string().trim().min(1).max(200),
        mime: z.string().max(120).nullable().optional(),
        size: z.number().int().min(0).max(10485760).nullable().optional(),
        caption: z.string().max(300).nullable().optional(),
      }),
    )
    .max(20)
    .optional(),
};
const responseInsert = z.object(responseFields);
const responseUpdate = z.object(responseFields).partial().required({ answers: true });

// Plain fields (no parameter properties) so Node can run this file directly in tests.
class Reject extends Error {
  readonly code: RejectCode;
  readonly fields?: Record<string, string>;
  constructor(code: RejectCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

function zodFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".") || "_"] ??= issue.code;
  return fields;
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new Reject("validation", "Invalid data", zodFields(r.error));
  return r.data;
}

/** Postgres / PostgREST error code to a reject code. */
export function rejectFromStore(error: StoreError): Reject {
  switch (error.code) {
    case "42501":
      return new Reject("forbidden", error.message);
    case "P0002":
      return new Reject("not_found", error.message);
    case "23503":
    case "23514":
    case "22023":
    case "22P02":
    case "23502":
      return new Reject(/closed|cancelled|validated/i.test(error.message) ? "locked" : "validation", error.message);
    default:
      return new Reject("server_error", error.message);
  }
}

const omit = <T extends Record<string, unknown>>(o: T, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

function dropUndefined(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

export type LocationResolver = (url: string, streetName: string | null) => Promise<{ region_id: number | null; district_id: number | null; ward_id: number | null; village_id: number | null }>;

export async function processPush(
  store: SyncStore,
  items: PushItem[],
  opts: { resolveLocation?: LocationResolver } = {},
): Promise<{ results: PushResult[]; events: SyncEvent[] }> {
  const results: PushResult[] = [];
  const events: SyncEvent[] = [];

  // A farmer's place from the API becomes the app's region, district, ward and village ids.
  const withLocation = async <T extends { location?: { url: string; street_name?: string | null } | null }>(p: T) => {
    const { location, ...rest } = p;
    if (!location) return rest;
    if (!opts.resolveLocation) throw new Reject("server_error", "Locations cannot be checked right now");
    try {
      return { ...rest, ...(await opts.resolveLocation(location.url, location.street_name ?? null)) };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "invalid" || code === "not_found") throw new Reject("validation", "Unknown place", { location: "invalid" });
      throw new Reject("server_error", "The location service did not answer");
    }
  };

  const resolve = async (table: StoreTable, r: Ref | null | undefined): Promise<string | null> => {
    if (!r) return null;
    if (r.id) return r.id;
    const row = await store.findByClientUuid(table, r.client_uuid!);
    if (!row) throw new Reject("parent_pending", `${table} ${r.client_uuid} has not synced yet`);
    return row.id;
  };

  const findTarget = async (table: StoreTable, target: Ref): Promise<StoredRow> => {
    const row = target.id ? await store.findById(table, target.id) : await store.findByClientUuid(table, target.client_uuid!);
    if (!row) throw new Reject("not_found", `${table} record not found`);
    return row;
  };

  const insertOnce = async (
    table: StoreTable,
    clientUuid: string,
    row: Record<string, unknown>,
  ): Promise<{ row: StoredRow; duplicate: boolean }> => {
    const existing = await store.findByClientUuid(table, clientUuid);
    if (existing) return { row: existing, duplicate: true };
    const { row: created, error } = await store.insert(table, { ...row, client_uuid: clientUuid });
    if (error) {
      // Another request created it in the meantime.
      if (error.code === "23505") {
        const raced = await store.findByClientUuid(table, clientUuid);
        if (raced) return { row: raced, duplicate: true };
      }
      throw rejectFromStore(error);
    }
    if (!created) throw new Reject("forbidden", "Not allowed");
    return { row: created, duplicate: false };
  };

  const applyUpdate = async (table: StoreTable, current: StoredRow, patch: Record<string, unknown>, base?: string | null) => {
    const serverUpdatedAt = current.updated_at ?? null;
    const { row, error } = await store.update(table, current.id, patch);
    if (error) throw rejectFromStore(error);
    if (!row) throw new Reject("forbidden", "Not allowed to change this record");
    const conflict = Boolean(base && serverUpdatedAt && new Date(serverUpdatedAt).getTime() > new Date(base).getTime());
    return { row, conflict, serverUpdatedAt };
  };

  const checkAttachments = (clientUuid: string, list: { path: string }[] | undefined) => {
    if (list?.some((a) => !a.path.startsWith(`${clientUuid}/`))) {
      throw new Reject("validation", "Attachment path does not belong to this response", { attachments: "type" });
    }
    return list;
  };

  const checkAnswers = async (versionId: string, clientUuid: string, answers: Record<string, unknown>): Promise<Answers> => {
    const version = await store.surveyVersion(versionId);
    if (!version || !version.published) throw new Reject("not_found", "Survey version not found");
    const def = parseDefinition(version.definition);
    const { errors, cleaned } = validateAnswers(def, answers as Answers);
    if (Object.keys(errors).length) throw new Reject("validation", "Some answers are not valid", errors);
    // Photos and signatures must live under this response's folder.
    for (const q of allQuestions(def)) {
      const v = cleaned[q.id];
      if (isMedia(q.type) && typeof v === "string" && !v.startsWith(`${clientUuid}/`)) {
        throw new Reject("validation", "Media path does not belong to this response", { [q.id]: "type" });
      }
    }
    return cleaned;
  };

  for (const item of items) {
    const clientUuid = "client_uuid" in item ? item.client_uuid : (item.target as Ref).client_uuid ?? null;
    const operation = item.op === "done" ? "status" : item.op;
    let result: PushResult;
    try {
      result = await (async (): Promise<PushResult> => {
        switch (`${item.table}:${item.op}`) {
          case "farmers:insert": {
            const it = item as Extract<PushItem, { table: "farmers"; op: "insert" }>;
            const p = await withLocation(parse(farmerInsert, it.payload));
            const { row, duplicate } = await insertOnce("farmers", it.client_uuid, dropUndefined({ ...omit(p, "has_photo"), phone: p.phone || null }));
            let upload: PushResult["upload"];
            if (p.has_photo) {
              const path = (row.photo_path as string | null) ?? `${row.id}/${it.client_uuid}.jpg`;
              if (!row.photo_path) {
                const { error } = await store.update("farmers", row.id, { photo_path: path });
                if (error) throw rejectFromStore(error);
              }
              upload = { bucket: "farmer-photos", path };
            }
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id, code: row.code ?? undefined, upload };
          }
          case "farmers:update": {
            const it = item as Extract<PushItem, { table: "farmers"; op: "update" }>;
            const p = await withLocation(parse(farmerUpdate, it.payload));
            const current = await findTarget("farmers", it.target);
            let patch = dropUndefined(omit(p, "has_photo"));
            if ("phone" in patch) patch = { ...patch, phone: patch.phone || null };
            let upload: PushResult["upload"];
            if (p.has_photo) {
              const path = `${current.id}/${it.item_id}.jpg`;
              patch.photo_path = path;
              upload = { bucket: "farmer-photos", path };
            }
            const { row, conflict, serverUpdatedAt } = await applyUpdate("farmers", current, patch, it.base_updated_at);
            return {
              item_id: it.item_id,
              status: conflict ? "conflict" : "applied",
              server_id: row.id,
              code: row.code ?? undefined,
              upload,
              server_updated_at: conflict ? (serverUpdatedAt ?? undefined) : undefined,
            };
          }
          case "farm_plots:insert": {
            const it = item as Extract<PushItem, { table: "farm_plots"; op: "insert" }>;
            const p = parse(farmInsert, it.payload);
            const farmerId = await resolve("farmers", p.farmer);
            const { row, duplicate } = await insertOnce("farm_plots", it.client_uuid, dropUndefined({ ...omit(p, "farmer"), farmer_id: farmerId }));
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id, code: row.code ?? undefined };
          }
          case "farm_plots:update": {
            const it = item as Extract<PushItem, { table: "farm_plots"; op: "update" }>;
            const p = parse(farmUpdate, it.payload);
            const current = await findTarget("farm_plots", it.target);
            const { row, conflict, serverUpdatedAt } = await applyUpdate("farm_plots", current, dropUndefined(omit(p, "farmer")), it.base_updated_at);
            return {
              item_id: it.item_id,
              status: conflict ? "conflict" : "applied",
              server_id: row.id,
              code: row.code ?? undefined,
              server_updated_at: conflict ? (serverUpdatedAt ?? undefined) : undefined,
            };
          }
          case "farm_photos:insert": {
            const it = item as Extract<PushItem, { table: "farm_photos"; op: "insert" }>;
            const p = parse(farmPhoto, it.payload);
            const farmId = await resolve("farm_plots", p.farm);
            const path = `${farmId}/${it.client_uuid}.jpg`;
            const { row, duplicate } = await insertOnce(
              "farm_photos",
              it.client_uuid,
              dropUndefined({ ...omit(p, "farm"), farm_id: farmId, storage_path: path }),
            );
            return {
              item_id: it.item_id,
              status: duplicate ? "duplicate" : "applied",
              server_id: row.id,
              upload: { bucket: "farm-photos", path: (row.storage_path as string | undefined) ?? path },
            };
          }
          case "survey_responses:insert": {
            const it = item as Extract<PushItem, { table: "survey_responses"; op: "insert" }>;
            const p = parse(responseInsert, it.payload);
            const existing = await store.findByClientUuid("survey_responses", it.client_uuid);
            if (existing) return { item_id: it.item_id, status: "duplicate", server_id: existing.id };
            const answers = await checkAnswers(p.version_id, it.client_uuid, p.answers);
            checkAttachments(it.client_uuid, p.attachments);
            const farmerId = await resolve("farmers", p.farmer);
            const farmId = await resolve("farm_plots", p.farm);
            const { row, duplicate } = await insertOnce(
              "survey_responses",
              it.client_uuid,
              dropUndefined({ ...omit(p, "farmer", "farm"), answers, farmer_id: farmerId, farm_id: farmId, submitted_at: p.submitted_at ?? undefined }),
            );
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id };
          }
          case "survey_responses:update": {
            const it = item as Extract<PushItem, { table: "survey_responses"; op: "update" }>;
            const p = parse(responseUpdate, it.payload);
            const current = await findTarget("survey_responses", it.target);
            if (current.validation_status === "valid") throw new Reject("locked", "This response was already validated");
            const answers = await checkAnswers(String(current.version_id), String(current.client_uuid), p.answers);
            const attachments = checkAttachments(String(current.client_uuid), p.attachments);
            const patch = dropUndefined({ answers, lat: p.lat, lng: p.lng, gps_accuracy_m: p.gps_accuracy_m, attachments });
            const { row, conflict, serverUpdatedAt } = await applyUpdate("survey_responses", current, patch, it.base_updated_at);
            return {
              item_id: it.item_id,
              status: conflict ? "conflict" : "applied",
              server_id: row.id,
              server_updated_at: conflict ? (serverUpdatedAt ?? undefined) : undefined,
            };
          }
          case "survey_assignments:status": {
            const it = item as Extract<PushItem, { table: "survey_assignments"; op: "status" }>;
            parse(z.object({ id }), it.target);
            parse(z.enum(["in_progress", "completed"]), it.status);
            const error = await store.setAssignmentStatus(it.target.id, it.status);
            if (error) throw rejectFromStore(error);
            return { item_id: it.item_id, status: "applied", server_id: it.target.id };
          }
          case "soil_samples:insert": {
            const it = item as Extract<PushItem, { table: "soil_samples"; op: "insert" }>;
            const p = parse(soilSample, it.payload);
            const farmId = await resolve("farm_plots", p.farm);
            const path = p.has_photo ? `${it.client_uuid}/site.jpg` : null;
            const { row, duplicate } = await insertOnce(
              "soil_samples",
              it.client_uuid,
              dropUndefined({ ...omit(p, "farm", "has_photo"), farm_id: farmId, photo_path: path ?? undefined }),
            );
            const stored = (row.photo_path as string | null) ?? path;
            return {
              item_id: it.item_id,
              status: duplicate ? "duplicate" : "applied",
              server_id: row.id,
              code: row.code ?? undefined,
              upload: stored ? { bucket: "soil-photos", path: stored } : undefined,
            };
          }
          case "pest_scans:insert": {
            const it = item as Extract<PushItem, { table: "pest_scans"; op: "insert" }>;
            const p = parse(pestScan, it.payload);
            const farmerId = await resolve("farmers", p.farmer);
            const farmId = await resolve("farm_plots", p.farm);
            const path = p.has_photo ? `${it.client_uuid}/photo.jpg` : null;
            const { row, duplicate } = await insertOnce(
              "pest_scans",
              it.client_uuid,
              dropUndefined({ ...omit(p, "farmer", "farm", "has_photo"), farmer_id: farmerId, farm_id: farmId, photo_path: path ?? undefined }),
            );
            const stored = (row.photo_path as string | null) ?? path;
            return {
              item_id: it.item_id,
              status: duplicate ? "duplicate" : "applied",
              server_id: row.id,
              code: row.code ?? undefined,
              upload: stored ? { bucket: "pest-scans", path: stored } : undefined,
            };
          }
          case "application_calendar:done": {
            const it = item as Extract<PushItem, { table: "application_calendar"; op: "done" }>;
            parse(z.object({ id }), it.target);
            parse(z.boolean(), it.done);
            const at = it.done_at ? parse(z.string().datetime({ offset: true }), it.done_at) : null;
            const error = await store.setCalendarDone(it.target.id, it.done, at);
            if (error) throw rejectFromStore(error);
            return { item_id: it.item_id, status: "applied", server_id: it.target.id };
          }
          case "farm_activities:insert": {
            const it = item as Extract<PushItem, { table: "farm_activities"; op: "insert" }>;
            const p = parse(activity, it.payload);
            const farmId = await resolve("farm_plots", p.farm);
            const { row, duplicate } = await insertOnce("farm_activities", it.client_uuid, dropUndefined({ ...omit(p, "farm"), farm_id: farmId }));
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id };
          }
          case "farm_expenses:insert": {
            const it = item as Extract<PushItem, { table: "farm_expenses"; op: "insert" }>;
            const p = parse(expense, it.payload);
            const farmId = await resolve("farm_plots", p.farm);
            // With a farm, the database takes the farmer from it.
            const farmerId = farmId ? undefined : await resolve("farmers", p.farmer);
            const { row, duplicate } = await insertOnce(
              "farm_expenses",
              it.client_uuid,
              dropUndefined({ ...omit(p, "farm", "farmer"), farm_id: farmId, farmer_id: farmerId }),
            );
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id };
          }
          case "harvests:insert": {
            const it = item as Extract<PushItem, { table: "harvests"; op: "insert" }>;
            const p = parse(harvest, it.payload);
            const farmId = await resolve("farm_plots", p.farm);
            const { row, duplicate } = await insertOnce("harvests", it.client_uuid, dropUndefined({ ...omit(p, "farm"), farm_id: farmId }));
            return { item_id: it.item_id, status: duplicate ? "duplicate" : "applied", server_id: row.id };
          }
          default:
            throw new Reject("validation", `Unsupported item ${item.table}:${item.op}`);
        }
      })();
    } catch (e) {
      const reject = e instanceof Reject ? e : new Reject("server_error", e instanceof Error ? e.message : String(e));
      result = { item_id: item.item_id, status: "rejected", reject: { code: reject.code, message: reject.message, ...(reject.fields ? { fields: reject.fields } : {}) } };
    }
    results.push(result);
    events.push({
      table_name: item.table,
      client_uuid: clientUuid,
      operation,
      result: result.status,
      error_code: result.reject?.code ?? null,
      conflict: result.status === "conflict" ? { server_updated_at: result.server_updated_at, client_ts: item.client_ts } : null,
      client_ts: item.client_ts ?? null,
    });
  }
  return { results, events };
}
