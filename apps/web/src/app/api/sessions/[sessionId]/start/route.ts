/**
 * POST /api/sessions/[sessionId]/start
 *
 * Start a multiplayer game session. Host-only. Validates all human slots
 * are filled and all players are ready. Sets session status to "active"
 * and emits SESSION_STARTED event to redirect all lobby clients.
 */

import { NextResponse } from "next/server";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireHost } from "@/lib/session-auth";
import { getHumanPlayers, getWorldState } from "@/lib/session-helpers";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const auth = await requireHost(request, sessionId);
  if ("response" in auth) return auth.response;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const worldState = getWorldState(session);
    const readyStates = worldState.readyStates ?? {};
    const humanPlayers = getHumanPlayers(session);

    // Host is always ready (they clicked Start). Check non-host players.
    const hostId = auth.identity.playerId;
    const unready = humanPlayers.filter((p) => p.id !== hostId && !readyStates[p.id]);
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
