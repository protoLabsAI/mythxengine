/**
 * POST /api/training/rate
 *
 * Records an explicit rating signal from the player for a specific
 * gameplay event. Emits PLAYER_RATED onto the training channel so the
 * gameplay-event sink can persist it and the reward reconciler can
 * back-fill `was_thumbed` on the target row.
 *
 * Phase 4 — training pipeline. No UI wiring in this file.
 * See docs/finetuning-data-pipeline.md §11.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getEventBus, createEvent } from "@/server/eventBus";

const RateSchema = z.object({
  rated_event_id: z.string().min(1),
  score: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  sessionId: z.string().min(1),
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

  const { rated_event_id, score, sessionId } = parsed.data;
  const channel = `session:${sessionId}:training`;

  try {
    getEventBus().publish(
      channel,
      createEvent(
        "PLAYER_RATED",
        channel,
        { rated_event_id, score },
        { type: "server" },
        sessionId
      )
    );
  } catch (err) {
    console.error("[/api/training/rate] Failed to emit PLAYER_RATED:", err);
    return NextResponse.json({ error: "Failed to emit event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
