import { NextResponse } from "next/server";
import { z } from "zod";
import { getSharedDb, getSessionManager } from "@/lib/sqlite-tool-context";
import { getEventBus, createEvent, Channels } from "@/server/eventBus";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import type { SessionState } from "@mythxengine/types";

// Request body schema for join
const JoinSessionSchema = z.object({
  /** 6-character session join code */
  joinCode: z.string().min(4).max(8).toUpperCase(),
  /** Player's display name */
  displayName: z.string().min(1).max(50),
  /**
   * Optional: ID of an existing AI-controlled player whose character the
   * joining human should take over. When provided the existing player record
   * is updated in-place (controlType → human) rather than creating a new one.
   */
  targetPlayerId: z.string().min(1).optional(),
});

// Request body schema for leave
const LeaveSessionSchema = z.object({
  /** Session ID to leave */
  sessionId: z.string().min(1),
  /** Player ID to remove */
  playerId: z.string().min(1),
});

// Internal member shape stored in worldState
interface SessionMember {
  displayName: string;
  role: "gm" | "player";
  joinedAt: string;
}

interface MultiplayerWorldState {
  joinCode?: string;
  members?: Record<string, SessionMember>;
  [key: string]: unknown;
}

/**
 * POST /api/sessions/join
 *
 * Join an existing session by code + display name.
 * Assigns the joining player the "player" role.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = JoinSessionSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { joinCode, displayName, targetPlayerId } = parseResult.data;

  try {
    const db = getSharedDb();
    const sessionManager = getSessionManager();

    // Look up the session by join code stored in state JSON
    const row = db
      .prepare("SELECT id FROM sessions WHERE json_extract(state, '$.worldState.joinCode') = ?")
      .get(joinCode) as { id: string } | undefined;

    if (!row) {
      return NextResponse.json({ error: "Invalid or expired session code" }, { status: 404 });
    }

    const sessionId = row.id;
    const session = (await sessionManager.get(sessionId)) as SessionState | null;

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    const worldState = (session.worldState ?? {}) as MultiplayerWorldState;
    const existingMembers = worldState.members ?? {};

    let playerId: string;
    let updatedPlayers: NonNullable<SessionState["players"]>;

    if (targetPlayerId) {
      // Take over an existing AI-controlled player's character.
      // Validate the target player exists in this session.
      const existingPlayer = (session.players ?? {})[targetPlayerId];
      if (!existingPlayer) {
        return NextResponse.json({ error: "Target player not found in session" }, { status: 404 });
      }

      // Update the existing player record: flip to human control with new identity.
      playerId = targetPlayerId;
      updatedPlayers = {
        ...(session.players ?? {}),
        [playerId]: {
          ...existingPlayer,
          name: displayName,
          controlType: "human" as const,
          status: "active" as const,
          lastActiveAt: now,
        },
      };
    } else {
      // Default path: create a fresh player with no character assigned.
      playerId = `player-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      updatedPlayers = {
        ...(session.players ?? {}),
        [playerId]: {
          id: playerId,
          name: displayName,
          role: "pc" as const,
          controlType: "human" as const,
          status: "active" as const,
          joinedAt: now,
          lastActiveAt: now,
        },
      };
    }

    const updatedSession: SessionState = {
      ...session,
      players: updatedPlayers,
      worldState: {
        ...worldState,
        members: {
          ...existingMembers,
          [playerId]: { displayName, role: "player", joinedAt: now },
        },
      },
    };

    await sessionManager.save(updatedSession);

    // Include characterId in response so the client can store it.
    const savedPlayer = updatedPlayers[playerId];
    const characterId = savedPlayer?.characterId;

    // Emit PLAYER_UPDATED so connected clients can show join notification.
    try {
      const eventBus = getEventBus();
      const channel = Channels.state(sessionId);
      eventBus.publish(
        channel,
        createEvent(
          "PLAYER_UPDATED",
          channel,
          {
            playerId,
            playerName: displayName,
            controlType: "human",
            characterId: characterId ?? null,
            joinedSession: true,
          },
          { type: "server" },
          sessionId
        )
      );
    } catch (emitErr) {
      // Non-fatal: log but don't fail the request
      console.warn("[/api/sessions/join] Failed to emit PLAYER_UPDATED:", emitErr);
    }

    // Issue session cookie for the joining player
    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId: characterId ?? undefined,
      isHost: false,
      role: "pc",
    });

    const response = NextResponse.json({
      sessionId,
      playerId,
      role: "player",
      name: session.metadata.name,
      ...(characterId ? { characterId } : {}),
    });
    setSessionCookie(response, token, request);
    return response;
  } catch (err) {
    console.error("[/api/sessions/join] Error:", err);
    return NextResponse.json({ error: "Failed to join session" }, { status: 500 });
  }
}

/**
 * DELETE /api/sessions/join
 *
 * Leave a session. Removes the player from the session's player list.
 */
export async function DELETE(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = LeaveSessionSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { sessionId, playerId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = (await sessionManager.get(sessionId)) as SessionState | null;

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Remove player from players record
    const updatedPlayers = { ...(session.players ?? {}) };
    delete updatedPlayers[playerId];

    // Remove from members in worldState
    const worldState = (session.worldState ?? {}) as MultiplayerWorldState;
    const updatedMembers = { ...(worldState.members ?? {}) };
    delete updatedMembers[playerId];

    const updatedSession: SessionState = {
      ...session,
      players: updatedPlayers,
      worldState: {
        ...worldState,
        members: updatedMembers,
      },
    };

    await sessionManager.save(updatedSession);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[/api/sessions/join] Leave error:", err);
    return NextResponse.json({ error: "Failed to leave session" }, { status: 500 });
  }
}
