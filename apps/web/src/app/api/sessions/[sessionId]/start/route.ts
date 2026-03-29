/**
 * POST /api/sessions/[sessionId]/start
 *
 * Start a multiplayer game session. Host-only. Validates all human slots
 * are filled and all players are ready. Sets session status to "active"
 * and emits SESSION_STARTED event to redirect all lobby clients.
 */

import { NextResponse } from "next/server";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { getSessionFromRequest } from "@/lib/session-token";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const identity = await getSessionFromRequest(request);

  if (!identity || identity.sessionId !== sessionId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  if (!identity.isHost) {
    return NextResponse.json({ error: "Only the host can start the game" }, { status: 403 });
  }

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const worldState = (session.worldState ?? {}) as Record<string, unknown>;
    const readyStates = (worldState.readyStates ?? {}) as Record<string, boolean>;
    const players = (session.players ?? {}) as Record<
      string,
      { id?: string; role?: string; controlType?: string; characterId?: string }
    >;

    // Check all human non-GM players are ready and have characters
    const humanPlayers = Object.values(players).filter(
      (p) => p.controlType === "human" && p.role !== "gm"
    );

    const unready = humanPlayers.filter((p) => !readyStates[p.id ?? ""]);
    if (unready.length > 0) {
      return NextResponse.json({ error: `${unready.length} player(s) not ready` }, { status: 400 });
    }

    const noCharacter = humanPlayers.filter((p) => !p.characterId);
    if (noCharacter.length > 0) {
      return NextResponse.json(
        { error: `${noCharacter.length} player(s) without characters` },
        { status: 400 }
      );
    }

    // Mark session as active
    await sessionManager.save({
      ...session,
      worldState: {
        ...worldState,
        status: "active",
        startedAt: new Date().toISOString(),
      },
    });

    // Emit SESSION_STARTED event — all lobby clients redirect to gameplay
    const eventBus = getEventBus();
    const channel = Channels.state(sessionId);
    eventBus.publish(
      channel,
      createEvent("SESSION_STARTED", channel, { sessionId }, { type: "server" }, sessionId)
    );

    return NextResponse.json({ status: "started" });
  } catch (err) {
    console.error("[/api/sessions/start] Error:", err);
    return NextResponse.json({ error: "Failed to start session" }, { status: 500 });
  }
}
