/**
 * POST /api/sessions/[sessionId]/token
 *
 * Issues a session cookie for a player who has already been created in the
 * session. Used by the solo wizard after character creation, and as a
 * migration path for existing sessions that predate the cookie system.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { getSessionPlayer, getHumanPlayers } from "@/lib/session-helpers";

const TokenRequestSchema = z.object({
  playerId: z.string().min(1),
  /** Optional: assign this character to the player before issuing the token */
  characterId: z.string().min(1).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = TokenRequestSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { playerId, characterId: assignCharacterId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    let session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Validate the player exists in this session
    let player = getSessionPlayer(session, playerId);
    if (!player) {
      return NextResponse.json({ error: "Player not found in session" }, { status: 404 });
    }

    // If a characterId was provided, assign it to the player
    if (assignCharacterId) {
      const characters = (session.characters ?? {}) as Record<string, unknown>;
      const character = characters[assignCharacterId];
      if (!character) {
        console.error(
          `[token] Character ${assignCharacterId} not found. Available:`,
          Object.keys(characters).slice(0, 5)
        );
        return NextResponse.json({ error: "Character not found" }, { status: 404 });
      }

      const updatedPlayers = {
        ...(session.players ?? {}),
        [playerId]: { ...player, characterId: assignCharacterId },
      };
      session = {
        ...session,
        players: updatedPlayers as typeof session.players,
      };
      await sessionManager.save(session);
      // Re-read player after update
      player = getSessionPlayer(session, playerId)!;
    }

    // Determine host status: GM role or first human PC
    const humanPlayers = getHumanPlayers(session);
    const isHost = player.role === "gm" || humanPlayers[0]?.id === playerId;

    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId: player.characterId,
      isHost,
      role: player.role === "gm" ? "gm" : "pc",
    });

    const response = NextResponse.json({ ok: true });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[/api/sessions/token] Error:", err);
    return NextResponse.json({ error: "Failed to issue token" }, { status: 500 });
  }
}
