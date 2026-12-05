/**
 * Decisions of the sync engine, kept free of Expo and SQLite imports so they
 * are unit-tested with Node (tests/sync-engine.test.ts). lib/sync.ts applies
 * them to the database.
 */
import { MAX_PUSH_ITEMS, type PushItem, type PushResult } from "./shared/sync-contract.ts";

export type OutboxState = "pending" | "rejected";

export type OutboxRow = {
  seq: number;
  item_id: string;
  table_name: PushItem["table"];
  op: PushItem["op"];
  record_key: string | null;
  item: PushItem;
  state: OutboxState;
  attempts: number;
};

/** Transient failures are retried this many times before they need attention. */
export const MAX_ATTEMPTS = 5;

/** Pending items in creation order, at most one batch. */
export function planBatch(rows: OutboxRow[], max = MAX_PUSH_ITEMS): OutboxRow[] {
  return rows
    .filter((r) => r.state === "pending")
    .sort((a, b) => a.seq - b.seq)
    .slice(0, max);
}

export type Outcome =
  | { kind: "done"; serverId?: string; code?: string; upload?: { bucket: string; path: string }; conflict: boolean; serverUpdatedAt?: string }
  | { kind: "retry"; message: string }
  | { kind: "reject"; code: string; message: string; fields?: Record<string, string> };

/**
 * What to do with an outbox row after the server answered.
 * `rejectedKeys` are records whose own insert was rejected: their children
 * cannot succeed until the parent is fixed, so they are rejected too.
 */
export function interpret(row: OutboxRow, result: PushResult | undefined, rejectedKeys: Set<string>): Outcome {
  if (!result) return { kind: "retry", message: "No answer for this item" };
  if (result.status === "applied" || result.status === "duplicate" || result.status === "conflict") {
    return {
      kind: "done",
      serverId: result.server_id,
      code: result.code,
      upload: result.upload,
      conflict: result.status === "conflict",
      serverUpdatedAt: result.server_updated_at,
    };
  }
  const reject = result.reject ?? { code: "server_error", message: "Rejected" };
  if (reject.code === "parent_pending") {
    const parent = parentKey(row.item);
    if (parent && rejectedKeys.has(parent)) return { kind: "reject", code: "parent_rejected", message: reject.message };
    return row.attempts + 1 >= MAX_ATTEMPTS ? { kind: "reject", code: reject.code, message: reject.message } : { kind: "retry", message: reject.message };
  }
  if (reject.code === "server_error") {
    return row.attempts + 1 >= MAX_ATTEMPTS ? { kind: "reject", code: reject.code, message: reject.message } : { kind: "retry", message: reject.message };
  }
  return { kind: "reject", code: reject.code, message: reject.message, fields: reject.fields };
}

/** Client uuid of the parent record an item depends on, if any. */
export function parentKey(item: PushItem): string | null {
  if (item.table === "farm_plots" && item.op === "insert") return item.payload.farmer?.client_uuid ?? null;
  if (item.table === "farm_photos") return item.payload.farm.client_uuid ?? null;
  if (item.table === "soil_samples") return item.payload.farm.client_uuid ?? null;
  if (item.table === "pest_scans") return item.payload.farmer.client_uuid ?? item.payload.farm?.client_uuid ?? null;
  if (item.table === "survey_responses" && item.op === "insert") return item.payload.farmer?.client_uuid ?? item.payload.farm?.client_uuid ?? null;
  return null;
}

/**
 * Local records the server no longer lets this user see (archived, or the
 * farmer was assigned to another officer). Records with unsynced changes or
 * never synced are kept.
 */
export function keysToRemove(local: { key: string; server_id: string | null; pending: number }[], visibleIds: string[]): string[] {
  const visible = new Set(visibleIds);
  return local.filter((r) => r.server_id && !r.pending && !visible.has(r.server_id)).map((r) => r.key);
}

/**
 * When a record created offline is edited before it synced, the change is
 * folded into its pending insert instead of queueing an update for a record
 * the server does not know yet.
 */
export function foldIntoInsert<T extends PushItem>(pendingInsert: T, patch: Record<string, unknown>): T {
  if (pendingInsert.op !== "insert") return pendingInsert;
  return { ...pendingInsert, payload: { ...pendingInsert.payload, ...patch } } as T;
}

/** Next pull time after a pull: truncated pulls continue immediately. */
export function shouldPullAgain(truncated: boolean, rounds: number, maxRounds = 10): boolean {
  return truncated && rounds < maxRounds;
}

/** Human summary for the header: Online, Offline, Syncing, N pending. */
export type SyncStatus = { online: boolean; syncing: boolean; pending: number; rejected: number };

export function statusKey(s: SyncStatus): "syncing" | "offline" | "attention" | "pending" | "online" {
  if (s.syncing) return "syncing";
  if (!s.online) return "offline";
  if (s.rejected > 0) return "attention";
  if (s.pending > 0) return "pending";
  return "online";
}
