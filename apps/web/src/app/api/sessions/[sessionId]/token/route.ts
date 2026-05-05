/**
 * POST /api/sessions/[sessionId]/token
 *
 * Issues a session cookie for a player who already exists in the session.
 * Used by the solo wizard after character creation, and as a migration
 * path for existing sessions that predate the cookie system.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { getSessionPlayer, getHumanPlayers } from "@/lib/session-helpers";

const TokenRequestSchema = z.object({
  playerId: z.string().min(1),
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

  const { playerId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const player = getSessionPlayer(session, playerId);
    if (!player) {
      return NextResponse.json({ error: "Player not found in session" }, { status: 404 });
    }

    // isHost = first human player (the session creator)
    const humanPlayers = getHumanPlayers(session);
    const hostPlayerId = (session as unknown as Record<string, unknown>).hostPlayerId as
      | string
      | undefined;
    const isHost = playerId === hostPlayerId || humanPlayers[0]?.id === playerId;

    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId: player.characterId,
      isHost,
      role: "pc",
    });

    const response = NextResponse.json({ ok: true });
    setSessionCookie(response, token, request);
    return response;
  } catch (err) {
    console.error("[/api/sessions/token] Error:", err);
    return NextResponse.json({ error: "Failed to issue token" }, { status: 500 });
  }
}
