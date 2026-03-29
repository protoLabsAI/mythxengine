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

    // Validate the player exists in this session
    const players = (session.players ?? {}) as Record<
      string,
      { id?: string; role?: string; characterId?: string; controlType?: string }
    >;
    const player = players[playerId];

    if (!player) {
      return NextResponse.json({ error: "Player not found in session" }, { status: 404 });
    }

    // Determine host status: GM role or first human PC
    const isHost =
      player.role === "gm" ||
      (session as unknown as Record<string, unknown>).gmPlayerId === playerId ||
      // For solo sessions: the first human player is the host
      Object.values(players).filter((p) => p.controlType === "human" && p.role !== "gm")[0]?.id ===
        playerId;

    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId: player.characterId,
      isHost,
      role: (player.role as "gm" | "player") || "player",
    });

    const response = NextResponse.json({ ok: true });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[/api/sessions/token] Error:", err);
    return NextResponse.json({ error: "Failed to issue token" }, { status: 500 });
  }
}
