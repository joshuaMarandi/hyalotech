import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { apiError, getApiContext, maintenanceBlock } from "@/lib/api/context";
import { MAX_PUSH_ITEMS, PUSH_TABLE_ORDER, SYNC_PROTOCOL_VERSION, type PushItem, type PushResponse } from "@/lib/sync/contract";
import { processPush } from "@/lib/sync/push";
import { resolveLocation } from "@/lib/locations/resolve";
import { supabaseStore } from "@/lib/sync/supabase-store";

// Envelope only; each item's payload is validated by processPush, which
// answers per item instead of failing the whole batch.
const envelope = z.object({
  protocol: z.number().int(),
  device_id: z.string().trim().min(1).max(100),
  items: z
    .array(
      z
        .object({
          item_id: z.string().min(1).max(64),
          client_ts: z.string().max(40),
          // Every table the contract knows; an unknown one would refuse the whole batch.
          table: z.enum(PUSH_TABLE_ORDER as [PushItem["table"], ...PushItem["table"][]]),
          op: z.enum(["insert", "update", "status", "done"]),
        })
        .passthrough(),
    )
    .max(MAX_PUSH_ITEMS),
});

/** POST /api/v1/sync/push - apply the phone's outbox in order (see lib/sync/contract.ts). */
export async function POST(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const blocked = await maintenanceBlock(ctx);
  if (blocked) return blocked;

  const parsed = envelope.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(422, "validation", "Invalid sync batch");
  if (parsed.data.protocol !== SYNC_PROTOCOL_VERSION) {
    return apiError(422, "validation", `Unsupported sync protocol ${parsed.data.protocol}; update the app`);
  }

  // Dynamic tables per item; RLS applies through the caller's JWT.
  const db = ctx.supabase as unknown as SupabaseClient;
  const { results, events } = await processPush(supabaseStore(db), parsed.data.items as unknown as PushItem[], {
    resolveLocation: async (url, street) => (await resolveLocation(url, street)).ids,
  });

  if (events.length) {
    const { error } = await db
      .from("sync_events")
      .insert(events.map((e) => ({ ...e, device_id: parsed.data.device_id, profile_id: ctx.user.id })));
    // The batch was applied; a failed log entry must not make the phone retry it.
    if (error) console.error("sync_events insert failed", error.message);
  }

  const body: PushResponse = { protocol: SYNC_PROTOCOL_VERSION, server_time: new Date().toISOString(), results };
  return NextResponse.json(body);
}
