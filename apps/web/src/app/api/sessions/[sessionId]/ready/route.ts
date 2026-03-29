/**
 * POST /api/sessions/[sessionId]/ready
 *
 * Toggle a player's ready state in the lobby. Reads identity from the
 * session cookie. Emits PLAYER_READY event for real-time lobby updates.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { getSessionFromRequest } from "@/lib/session-token";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const ReadySchema = z.object({
  ready: z.boolean(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const identity = await getSessionFromRequest(request);

  if (!identity || identity.sessionId !== sessionId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = ReadySchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { ready } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Update ready state in worldState
    const worldState = (session.worldState ?? {}) as Record<string, unknown>;
    const readyStates = (worldState.readyStates ?? {}) as Record<string, boolean>;
    readyStates[identity.playerId] = ready;

    await sessionManager.save({
      ...session,
      worldState: { ...worldState, readyStates },
    });

    // Emit PLAYER_READY event
    const eventBus = getEventBus();
    const channel = Channels.state(sessionId);
    eventBus.publish(
      channel,
      createEvent(
        "PLAYER_READY",
        channel,
        {
          playerId: identity.playerId,
          ready,
        },
        { type: "server" },
        sessionId
      )
    );

    return NextResponse.json({ ok: true, ready });
  } catch (err) {
    console.error("[/api/sessions/ready] Error:", err);
    return NextResponse.json({ error: "Failed to update ready state" }, { status: 500 });
  }
}
