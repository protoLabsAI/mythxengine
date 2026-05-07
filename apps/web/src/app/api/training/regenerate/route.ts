/**
 * Training Signal: Player Regeneration
 *
 * POST /api/training/regenerate
 *
 * Records that the player rejected the current narrator turn and wants
 * a fresh response. Emits a PLAYER_REGENERATED bus event that the
 * gameplay sink persists as `player_regenerated`; the reward reconciler
 * then back-fills `was_undone = 1` on every event in that turn.
 *
 * Body:
 *   sessionId           – active session
 *   regenerated_turn_id – the AI SDK message.id of the turn being
 *                         regenerated (equals trainingTurnId set in /api/chat)
 *
 * Note: "explore a different angle" affordances should NOT call this
 * endpoint — regenerate signals that the whole turn is being discarded.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const RegenerateSchema = z.object({
  sessionId: z.string().min(1),
  regenerated_turn_id: z.string().min(1),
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

  const { sessionId, regenerated_turn_id } = parsed.data;

  try {
    const eventBus = getEventBus();
    eventBus.publish(
      Channels.state(sessionId),
      createEvent(
        "PLAYER_REGENERATED",
        Channels.state(sessionId),
        { regenerated_turn_id },
        { type: "client", role: "player" },
        sessionId
      )
    );
  } catch (err) {
    console.error("[/api/training/regenerate] EventBus publish failed:", err);
    return NextResponse.json({ error: "Failed to emit regenerate event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
