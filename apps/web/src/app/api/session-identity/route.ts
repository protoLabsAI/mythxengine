/**
 * GET /api/session-identity
 *
 * Lightweight endpoint that reads the mythx-session cookie and returns
 * the decoded player identity. Replaces client-side sessionStorage reads.
 */

import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/session-token";

export async function GET(request: Request) {
  const identity = await getSessionFromRequest(request);

  if (!identity) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  return NextResponse.json({
    sessionId: identity.sessionId,
    playerId: identity.playerId,
    characterId: identity.characterId ?? null,
    isHost: identity.isHost,
    role: identity.role,
  });
}
