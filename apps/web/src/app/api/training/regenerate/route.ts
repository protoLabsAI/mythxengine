/**
 * POST /api/training/regenerate
 *
 * Records a regeneration signal from the player for a specific turn.
 * Emits PLAYER_REGENERATED onto the training channel so the gameplay-event
 * sink can persist it and the reward reconciler can back-fill `was_undone`
 * on the preceding rows for that turn.
 *
 * Phase 4 — training pipeline. No UI wiring in this file.
 * See docs/finetuning-data-pipeline.md §11.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getEventBus, createEvent } from "@/server/eventBus";

const RegenerateSchema = z.object({
  regenerated_turn_id: z.string().min(1),
  sessionId: z.string().min(1),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = RegenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { regenerated_turn_id, sessionId } = parsed.data;
  const channel = `session:${sessionId}:training`;

  try {
    getEventBus().publish(
      channel,
      createEvent(
        "PLAYER_REGENERATED",
        channel,
        { regenerated_turn_id },
        { type: "server" },
        sessionId
      )
    );
  } catch (err) {
    console.error("[/api/training/regenerate] Failed to emit PLAYER_REGENERATED:", err);
    return NextResponse.json({ error: "Failed to emit event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
