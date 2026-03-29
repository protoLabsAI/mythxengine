import { NextResponse } from "next/server";
import { z } from "zod";
import { getSharedDb, getSessionManager } from "@/lib/sqlite-tool-context";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";

// Request body schema
const CreateSessionSchema = z.object({
  /** Session display name */
  name: z.string().min(1).max(100),
  /** GM's display name */
  displayName: z.string().min(1).max(50),
  /** Optional world pack to associate with the session */
  worldPackId: z.string().optional(),
});

/**
 * Generate a 6-character alphanumeric join code (uppercase letters + digits).
 * Excludes visually ambiguous characters: 0, O, I, 1, L.
 */
function generateJoinCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Find an unused join code (retries up to 5 times to avoid collisions).
 */
function generateUniqueJoinCode(db: ReturnType<typeof getSharedDb>): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateJoinCode();
    // Check if any active session already uses this code
    const existing = db
      .prepare("SELECT id FROM sessions WHERE json_extract(state, '$.worldState.joinCode') = ?")
      .get(code);
    if (!existing) return code;
  }
  // Fallback: return a code even if collision check fails after 5 attempts
  return generateJoinCode();
}

/**
 * POST /api/sessions/create
 *
 * Creates a new multiplayer session. The creator is assigned the GM role.
 * Returns the session ID, join code, and GM player ID.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = CreateSessionSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { name, displayName, worldPackId } = parseResult.data;

  try {
    const db = getSharedDb();
    const sessionManager = getSessionManager();

    // Generate a unique session ID and join code
    const sessionId = `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const joinCode = generateUniqueJoinCode(db);
    const now = new Date().toISOString();

    // GM player ID
    const gmPlayerId = `player-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Create base session via getOrCreate, then augment with multiplayer state
    const session = await sessionManager.getOrCreate(sessionId, name);

    const gmPlayer = {
      id: gmPlayerId,
      name: displayName,
      role: "gm" as const,
      controlType: "human" as const,
      status: "active" as const,
      joinedAt: now,
      lastActiveAt: now,
    };

    const updatedSession = {
      ...session,
      metadata: {
        ...session.metadata,
        name,
      },
      worldPackId: worldPackId ?? session.worldPackId,
      players: {
        [gmPlayerId]: gmPlayer,
      },
      gmPlayerId,
      worldState: {
        ...session.worldState,
        joinCode,
        members: {
          [gmPlayerId]: { displayName, role: "gm", joinedAt: now },
        },
      },
    };

    await sessionManager.save(updatedSession);

    // Issue session cookie for the GM
    const token = await issueSessionToken({
      sessionId,
      playerId: gmPlayerId,
      isHost: true,
      role: "gm",
    });

    const response = NextResponse.json({
      sessionId,
      joinCode,
      gmPlayerId,
      name,
    });
    setSessionCookie(response, token);
    console.log(
      `[/api/sessions/create] Cookie set for session=${sessionId} player=${gmPlayerId}`,
      "Set-Cookie header:",
      response.headers.get("set-cookie")?.slice(0, 80) ?? "MISSING"
    );
    return response;
  } catch (err) {
    console.error("[/api/sessions/create] Error:", err);
    return NextResponse.json({ error: "Failed to create session" }, { status: 500 });
  }
}
