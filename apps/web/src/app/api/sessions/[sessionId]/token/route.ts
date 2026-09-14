import { hasSetupOwner, setupTokenResponse } from "@/server/sessions/setup";
/**
 * POST /api/sessions/[sessionId]/token
 *
 * Issues a session cookie for a player in the session. Two modes:
 *
 * 1. **Explicit playerId** — caller supplies `{ playerId }`. Used by the
 *    solo wizard right after character creation (it knows the id) and by
 *    the legacy `sessionStorage` → cookie migration path.
 *
 * 2. **Host claim (no body / empty body)** — caller posts nothing and the
 *    server picks the first human player. This is the "I clicked a
 *    session card on this device but never had a cookie for it" path —
 *    e.g. sessions created by the chat harness, sessions opened in a
 *    different browser, or sessions whose cookie was cleared. While
 *    multiplayer is deferred this is safe (single-machine solo play);
 *    when multiplayer returns we'll want stricter auth here.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { getSessionPlayer, getHumanPlayers } from "@/lib/session-helpers";

const TokenRequestSchema = z.object({
  playerId: z.string().min(1).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  // Empty body is allowed for the host-claim path. Only fail when the
  // body is present-but-malformed.
  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
  }

  if (hasSetupOwner(request)) return setupTokenResponse(request, sessionId, body);

  const parseResult = TokenRequestSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { playerId: requestedPlayerId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const humanPlayers = getHumanPlayers(session);

    // If no playerId supplied, fall back to the first human player —
    // the session's host. Returns 404 if the session has no human
    // players yet (still in setup); the caller should retry after
    // character creation.
    const playerId = requestedPlayerId ?? humanPlayers[0]?.id;
    if (!playerId) {
      return NextResponse.json(
        { error: "No human player to claim — session has no host yet" },
        { status: 404 }
      );
    }

    const player = getSessionPlayer(session, playerId);
    if (!player) {
      return NextResponse.json({ error: "Player not found in session" }, { status: 404 });
    }

    // isHost = first human player (the session creator)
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

    const response = NextResponse.json({
      ok: true,
      playerId,
      isHost,
      claimed: !requestedPlayerId,
    });
    setSessionCookie(response, token, request);
    return response;
  } catch (err) {
    console.error("[/api/sessions/token] Error:", err);
    return NextResponse.json({ error: "Failed to issue token" }, { status: 500 });
  }
}
