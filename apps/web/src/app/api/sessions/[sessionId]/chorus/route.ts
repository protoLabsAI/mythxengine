/**
 * Spectator Chorus Channel API
 *
 * POST /api/sessions/[sessionId]/chorus
 *
 * Accepts a reaction/message from any player and publishes it to the
 * real-time chorus channel for the session. No persistence — real-time only.
 */

import { getEventBus } from "@/server/eventBus";

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { playerId, characterName, message } = body;

  if (!playerId || !characterName || !message) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  const eventBus = getEventBus();
  eventBus.publish(`session:${sessionId}:chorus`, {
    id: `chorus-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type: "CHORUS_MESSAGE",
    channel: `session:${sessionId}:chorus`,
    timestamp: Date.now(),
    source: { type: "server" },
    sessionId,
    payload: { playerId, characterName, message },
  });

  return Response.json({ ok: true });
}
