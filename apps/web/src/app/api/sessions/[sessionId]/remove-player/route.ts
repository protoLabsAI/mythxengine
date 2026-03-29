/**
 * POST /api/sessions/[sessionId]/remove-player
 *
 * Host-only. Removes an AI player from the session.
 * Cannot remove human players — they leave on their own.
 *
 * Input: { playerId: string }
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireHost } from "@/lib/session-auth";
import { getSessionPlayer } from "@/lib/session-helpers";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const RemovePlayerSchema = z.object({
  playerId: z.string().min(1),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireHost(request, sessionId);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = RemovePlayerSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { playerId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const player = getSessionPlayer(session, playerId);
    if (!player) {
      return NextResponse.json({ error: "Player not found" }, { status: 404 });
    }

    if (player.controlType !== "ai") {
      return NextResponse.json({ error: "Can only remove AI players" }, { status: 400 });
    }

    // Remove player and their character
    const updatedPlayers = { ...(session.players ?? {}) } as Record<string, unknown>;
    delete updatedPlayers[playerId];

    const updatedCharacters = { ...(session.characters ?? {}) } as Record<string, unknown>;
    if (player.characterId) {
      delete updatedCharacters[player.characterId];
    }

    await sessionManager.save({
      ...session,
      players: updatedPlayers as typeof session.players,
      characters: updatedCharacters as typeof session.characters,
    });

    // Notify lobby clients
    const eventBus = getEventBus();
    const channel = Channels.state(sessionId);
    eventBus.publish(
      channel,
      createEvent(
        "PLAYER_UPDATED",
        channel,
        { playerId, removed: true },
        { type: "server" },
        sessionId
      )
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[remove-player] Error:", err);
    return NextResponse.json({ error: "Failed to remove player" }, { status: 500 });
  }
}
