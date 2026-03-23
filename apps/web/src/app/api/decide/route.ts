/**
 * POST /api/decide
 *
 * AI decision endpoint for auto-mode gameplay.
 *
 * Given a session ID, analyzes the current game state and returns the next
 * structured action (tool name + params) without using synthetic user messages.
 *
 * Used by the auto-mode manager (auto-mode.ts) and can also be called directly
 * by external clients that want AI-driven action suggestions.
 *
 * Request body:
 *   { sessionId: string }
 *
 * Response:
 *   { tool: string; input: Record<string, unknown>; reasoning?: string }
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { decideNextAction } from "@/server/game-loop/auto-mode";
import { getGameLoopContext } from "@/server/game-loop/context";
import { getSessionManager } from "@/lib/sqlite-tool-context";

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

const RequestSchema = z.object({
  sessionId: z.string().min(1, "sessionId is required"),
});

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

/**
 * POST /api/decide
 *
 * Returns an AI-decided action for the given session.
 */
export async function POST(request: Request): Promise<NextResponse> {
  // Parse request body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Validate
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { sessionId } = parsed.data;

  // Verify session exists
  const sessionManager = getSessionManager();
  const session = await sessionManager.get(sessionId);
  if (!session) {
    return NextResponse.json(
      { error: `Session not found: ${sessionId}` },
      { status: 404 }
    );
  }

  // Get game loop context and run the AI decision
  try {
    const ctx = getGameLoopContext();
    const decision = await decideNextAction(sessionId, ctx);

    return NextResponse.json(decision);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[/api/decide] Decision failed for session "${sessionId}":`, message);
    return NextResponse.json(
      { error: "Decision engine failed", details: message },
      { status: 500 }
    );
  }
}
