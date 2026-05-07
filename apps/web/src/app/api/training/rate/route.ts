/**
 * POST /api/training/rate
 *
 * Records an explicit rating signal from the player for a specific
 * gameplay event. Emits PLAYER_RATED onto the training channel so the
 * gameplay-event sink can persist it and the reward reconciler can
 * back-fill `was_thumbed` on the target row.
 *
 * Two body shapes accepted:
 *
 * 1. `{ rated_event_id, score, sessionId }` — UI flow. The thumbs
 *    widget knows the specific row id it's rating. Reward reconciler
 *    marks that single row.
 *
 * 2. `{ rated_turn_id, score, sessionId }` — programmatic / harness
 *    flow. The caller knows the chat turn id (from the
 *    `x-mythx-turn-id` response header) but not the specific row id.
 *    Server resolves to the latest `narrator_generated` row in that
 *    turn — that's the one the player saw and is rating. Falls back
 *    to `chat_turn_started` if no narrator row exists yet (turn was
 *    pure tool-calls / no prose).
 *
 * Phase 4 — training pipeline. No UI wiring in this file.
 * See docs/finetuning-data-pipeline.md §4.2.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getEventBus, createEvent } from "@/server/eventBus";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { getLatestEventByTurn } from "@mythxengine/storage";

// One-of: rated_event_id (specific row) OR rated_turn_id (server-resolves).
const RateSchema = z
  .object({
    score: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
    sessionId: z.string().min(1),
    rated_event_id: z.string().min(1).optional(),
    rated_turn_id: z.string().min(1).optional(),
  })
  .refine((d) => Boolean(d.rated_event_id) !== Boolean(d.rated_turn_id), {
    message: "Provide exactly one of `rated_event_id` or `rated_turn_id`",
  });

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = RateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { score, sessionId } = parsed.data;
  let rated_event_id = parsed.data.rated_event_id;

  // Resolve turn-id form to a specific row id. Reward reconciler
  // doesn't know about turn ids — it only marks individual rows.
  if (!rated_event_id && parsed.data.rated_turn_id) {
    const db = getSharedDb();
    const row =
      getLatestEventByTurn(db, parsed.data.rated_turn_id, "narrator_generated") ??
      getLatestEventByTurn(db, parsed.data.rated_turn_id, "chat_turn_started");
    if (!row) {
      return NextResponse.json(
        {
          error: `No gameplay_events rows found for turn ${parsed.data.rated_turn_id} — events may not have been sunk yet (try waiting a moment after the turn completes).`,
        },
        { status: 404 }
      );
    }
    rated_event_id = String(row.id);
  }

  if (!rated_event_id) {
    // Belt-and-suspenders — schema refinement should have caught this.
    return NextResponse.json({ error: "Could not resolve rated_event_id" }, { status: 400 });
  }

  const channel = `session:${sessionId}:training`;
  try {
    getEventBus().publish(
      channel,
      createEvent("PLAYER_RATED", channel, { rated_event_id, score }, { type: "server" }, sessionId)
    );
  } catch (err) {
    console.error("[/api/training/rate] Failed to emit PLAYER_RATED:", err);
    return NextResponse.json({ error: "Failed to emit event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, rated_event_id });
}
