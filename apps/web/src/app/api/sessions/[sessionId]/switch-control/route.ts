/**
 * PC Control Switch API
 *
 * GET  /api/sessions/[sessionId]/switch-control — list players with their control types and join code
 * POST /api/sessions/[sessionId]/switch-control — switch a player's controlType (AI <-> human)
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { allSharedTools } from "@rpg-mcp/tools";
import { createSqliteToolContext, getSessionManager } from "@/lib/sqlite-tool-context";
import { getSessionFromRequest } from "@/lib/session-token";

// ---- GET --------------------------------------------------------------------

/**
 * Returns all players in the session (non-GM PCs) with their current
 * control type, plus the session join code.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  // Require valid session cookie
  const identity = await getSessionFromRequest(request);
  if (!identity || identity.sessionId !== sessionId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Cast to typed record — players is Record<string, Player> per @rpg-mcp/types
    const allPlayers = Object.values(session.players ?? {}) as Array<{
      id: string;
      name: string;
      role: string;
      controlType: string;
      status: string;
      characterId?: string;
    }>;
    const worldState = session.worldState as Record<string, unknown> | undefined;
    const joinCode = (worldState?.joinCode as string | undefined) ?? null;

    // Build character name lookup
    const characters = (session.characters ?? {}) as Record<string, { name?: string }>;

    return NextResponse.json({
      players: allPlayers.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        controlType: p.controlType,
        status: p.status,
        characterId: p.characterId ?? null,
        characterName: p.characterId ? (characters[p.characterId]?.name ?? null) : null,
      })),
      joinCode,
    });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/switch-control GET] Error:`, err);
    return NextResponse.json({ error: "Failed to fetch players" }, { status: 500 });
  }
}

// ---- POST -------------------------------------------------------------------

const SwitchControlSchema = z.object({
  playerId: z.string().min(1, "playerId is required"),
  controlType: z.enum(["human", "ai"]),
});

/**
 * Switches a player's controlType using the update_player tool.
 * Body: { playerId: string, controlType: "human" | "ai" }
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  // Only host can switch player control
  const identity = await getSessionFromRequest(request);
  if (!identity || identity.sessionId !== sessionId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  if (!identity.isHost) {
    return NextResponse.json({ error: "Only the host can switch control" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parseResult = SwitchControlSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { playerId, controlType } = parseResult.data;

    // Find the update_player tool
    const tool = allSharedTools.find((t) => t.name === "update_player");
    if (!tool) {
      return NextResponse.json({ error: "update_player tool not found" }, { status: 500 });
    }

    // Create SQLite-backed tool context
    const ctx = createSqliteToolContext();

    // Validate and run the tool
    const toolInput = { sessionId, playerId, controlType };
    const toolInputResult = tool.inputSchema.safeParse(toolInput);
    if (!toolInputResult.success) {
      return NextResponse.json(
        { error: "Invalid tool parameters", details: toolInputResult.error.issues },
        { status: 400 }
      );
    }

    console.log(
      `[/api/sessions/${sessionId}/switch-control] Switching player ${playerId} to ${controlType}`
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (tool.handler as any)(toolInputResult.data, ctx);

    return NextResponse.json({ success: true, result });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/switch-control POST] Error:`, err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Unknown error",
        stack: process.env.NODE_ENV === "development" ? (err as Error).stack : undefined,
      },
      { status: 500 }
    );
  }
}
