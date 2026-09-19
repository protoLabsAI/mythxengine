/**
 * PC Control Switch API
 *
 * GET  /api/sessions/[sessionId]/switch-control — list players with their control types and join code
 * POST /api/sessions/[sessionId]/switch-control — switch a player's controlType (AI <-> human)
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { allSharedTools, runToolHandler } from "@mythxengine/tools";
import type { ToolContext } from "@mythxengine/types";
import { createSqliteToolContext, getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession, requireHost } from "@/lib/session-auth";
import { getSessionPlayers, getWorldState, getCharacterName } from "@/lib/session-helpers";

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

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const allPlayers = getSessionPlayers(session);
    const worldState = getWorldState(session);

    return NextResponse.json({
      players: allPlayers.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        controlType: p.controlType,
        status: p.status,
        characterId: p.characterId ?? null,
        characterName: p.characterId ? (getCharacterName(session, p.characterId) ?? null) : null,
      })),
      joinCode: worldState.joinCode ?? null,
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

  const auth = await requireHost(request, sessionId);
  if ("response" in auth) return auth.response;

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

    // A throw drops the session's cached snapshot, so the next tool's save
    // can't write this one's half-applied change (#828)
    const handler = tool.handler as (input: unknown, ctx: ToolContext) => Promise<unknown>;
    const validated = toolInputResult.data;
    const result = await runToolHandler(() => handler(validated, ctx), validated, ctx);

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
