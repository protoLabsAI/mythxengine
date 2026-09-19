/**
 * Player Action Submission API
 *
 * Handles player action submissions triggered by PLAYER_INPUT_REQUESTED events.
 * Called when a human player submits their action in response to an agent
 * request_player_input tool call.
 *
 * POST /api/sessions/[sessionId]/action
 * Body: { playerId: string, action: string, target?: string }
 *
 * Requires a session cookie for this session, and you may only act as
 * yourself: the submitted `playerId` must be your own, unless you are the
 * host, who may answer for a player in the session (an AI-controlled PC,
 * say). Without this the endpoint took any action for any player id from
 * anyone who could reach it (#837). The UI already refused to submit as
 * anyone but the current player, so this is the same rule, enforced where
 * it counts.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { allSharedTools, runToolHandler } from "@mythxengine/tools";
import type { ToolContext } from "@mythxengine/types";
import { createSqliteToolContext, getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";
import { getSessionPlayer } from "@/lib/session-helpers";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const SubmitActionSchema = z.object({
  playerId: z.string().min(1, "playerId is required"),
  action: z.string().min(1, "action is required"),
  target: z.string().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;
  const { identity } = auth;

  try {
    const body = await request.json();

    // Validate request body
    const parseResult = SubmitActionSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { playerId, action, target } = parseResult.data;

    // You act as yourself. The host may answer for someone else in the
    // session, but only for a player who is actually in it — otherwise a
    // host could submit under any id at all, which is the membership half
    // of the same hole.
    if (playerId !== identity.playerId) {
      if (!identity.isHost) {
        return NextResponse.json(
          { error: "You can only submit actions for your own player" },
          { status: 403 }
        );
      }
      const session = await getSessionManager().get(sessionId);
      if (!session) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }
      if (!getSessionPlayer(session, playerId)) {
        return NextResponse.json(
          { error: `No player ${playerId} in this session` },
          { status: 403 }
        );
      }
    }

    // Build action string — combine action and target if provided
    const actionString = target ? `${action}: ${target}` : action;

    // Find submit_player_action tool
    const tool = allSharedTools.find((t) => t.name === "submit_player_action");
    if (!tool) {
      return NextResponse.json({ error: "submit_player_action tool not found" }, { status: 500 });
    }

    // Create SQLite-backed tool context
    const ctx = createSqliteToolContext();

    // Validate tool input
    const toolInput = { sessionId, playerId, action: actionString };
    const toolInputResult = tool.inputSchema.safeParse(toolInput);
    if (!toolInputResult.success) {
      return NextResponse.json(
        { error: "Invalid tool parameters", details: toolInputResult.error.issues },
        { status: 400 }
      );
    }

    // Execute the tool
    console.log(`[/api/sessions/${sessionId}/action] Submitting action for player ${playerId}`);
    // A throw drops the session's cached snapshot, so the next tool's save
    // can't write this one's half-applied change (#828)
    const handler = tool.handler as (input: unknown, ctx: ToolContext) => Promise<unknown>;
    const validated = toolInputResult.data;
    const result = await runToolHandler(() => handler(validated, ctx), validated, ctx);

    // Publish PLAYER_ACTION_SUBMITTED event to interrupt channel
    const eventBus = getEventBus();
    eventBus.publish(
      Channels.interrupt(sessionId),
      createEvent(
        "PLAYER_ACTION_SUBMITTED",
        Channels.interrupt(sessionId),
        { playerId, action: actionString, result },
        { type: "server" },
        sessionId
      )
    );

    return NextResponse.json({
      success: true,
      sessionId,
      playerId,
      action: actionString,
      result,
    });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/action POST] Error:`, err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Unknown error",
        stack: process.env.NODE_ENV === "development" ? (err as Error).stack : undefined,
      },
      { status: 500 }
    );
  }
}
