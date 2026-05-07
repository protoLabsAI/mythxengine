/**
 * Training Signal: Player Rating
 *
 * POST /api/training/rate
 *
 * Records an explicit thumbs-up / thumbs-down from the player for a
 * narrator message. Emits a PLAYER_RATED bus event that the gameplay
 * sink persists as `player_rated`; the reward reconciler then
 * back-fills `was_thumbed` on the referenced narrator_generated row.
 *
 * Body:
 *   sessionId     – active session
 *   rated_turn_id – the AI SDK message.id of the narrator message
 *                   (equals trainingTurnId set in /api/chat)
 *   score         – -1 (dislike) | 0 (neutral) | 1 (like) | 2 (bookmark)
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const RateSchema = z.object({
  sessionId: z.string().min(1),
  rated_turn_id: z.string().min(1),
  score: z.union([z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]),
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

  const { sessionId, rated_turn_id, score } = parsed.data;

  try {
    const eventBus = getEventBus();
    eventBus.publish(
      Channels.state(sessionId),
      createEvent(
        "PLAYER_RATED",
        Channels.state(sessionId),
        { rated_turn_id, score },
        { type: "client", role: "player" },
        sessionId
      )
    );
  } catch (err) {
    console.error("[/api/training/rate] EventBus publish failed:", err);
    return NextResponse.json({ error: "Failed to emit rating event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
