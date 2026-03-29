/**
 * POST /api/sessions/[sessionId]/assign-character
 *
 * Links a character to an existing player record and re-issues the
 * session cookie with the characterId. Used by joiners in the lobby
 * after creating their character.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { getSessionPlayer } from "@/lib/session-helpers";

const AssignCharacterSchema = z.object({
  playerId: z.string().min(1),
  characterId: z.string().min(1),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = AssignCharacterSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { playerId, characterId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Verify both player and character exist
    const player = getSessionPlayer(session, playerId);
    if (!player) {
      return NextResponse.json({ error: "Player not found" }, { status: 404 });
    }

    const characters = session.characters ?? {};
    if (!(characterId in (characters as Record<string, unknown>))) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    // Update the player record with the characterId
    const updatedPlayers = {
      ...(session.players ?? {}),
      [playerId]: { ...player, characterId },
    };

    await sessionManager.save({
      ...session,
      players: updatedPlayers as typeof session.players,
    });

    // Re-issue cookie with characterId
    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId,
      isHost: auth.identity.isHost,
      role: auth.identity.role,
    });

    const response = NextResponse.json({ ok: true, characterId });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[assign-character] Error:", err);
    return NextResponse.json({ error: "Failed to assign character" }, { status: 500 });
  }
}
