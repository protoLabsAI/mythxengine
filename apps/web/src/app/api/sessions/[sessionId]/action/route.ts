/**
 * Player Action Submission API
 *
 * Handles player action submissions triggered by PLAYER_INPUT_REQUESTED events.
 * Called when a human player submits their action in response to an agent
 * request_player_input tool call.
 *
 * POST /api/sessions/[sessionId]/action
 * Body: { playerId: string, action: string, target?: string }
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { allSharedTools } from "@rpg-mcp/tools";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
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

    // Build action string — combine action and target if provided
    const actionString = target ? `${action}: ${target}` : action;

    // Find submit_player_action tool
    const tool = allSharedTools.find((t) => t.name === "submit_player_action");
    if (!tool) {
      return NextResponse.json(
        { error: "submit_player_action tool not found" },
        { status: 500 }
      );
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (tool.handler as any)(toolInputResult.data, ctx);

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
        stack:
          process.env.NODE_ENV === "development" ? (err as Error).stack : undefined,
      },
      { status: 500 }
    );
  }
}
