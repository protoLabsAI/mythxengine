/**
 * POST /api/narrative
 *
 * AI as Narrative Engine — streaming narrative text endpoint.
 *
 * Accepts game context (recent actions with outcomes, current state snapshot,
 * world summary, scene context) and returns streaming narrative prose.
 *
 * Uses streamText with a narrative-only system prompt — no tools registered.
 * The AI narrates what just happened based on the provided action results.
 *
 * Request body:
 *   {
 *     recentActions: Array<{ toolName: string; result: unknown; timestamp?: number }>,
 *     currentState?: {
 *       characters?: Record<string, { name?: string; archetype?: string }>,
 *       combat?: { round?: number } | null,
 *       worldState?: Record<string, unknown>,
 *     },
 *     worldSummary?: string,
 *     sceneContext?: string,
 *     triggeredBy?: string,   // the tool name that triggered this narration
 *     tone?: string,          // genre/tone for adaptation (dark, heroic, comedy, mystery, horror)
 *   }
 *
 * Response:
 *   text/plain streaming response with narrative prose
 */

import { randomUUID } from "node:crypto";

import { streamText } from "ai";
import { z } from "zod";
import { getModel } from "@/lib/ai-provider";
import { buildNarrativeSystemPrompt } from "./prompt";
import { getTelemetryConfig } from "@/lib/langfuse";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { getSessionFromRequest } from "@/lib/session-token";

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

const ActionRecordSchema = z.object({
  toolName: z.string(),
  result: z.unknown(),
  timestamp: z.number().optional(),
});

const CurrentStateSchema = z.object({
  characters: z
    .record(z.string(), z.object({ name: z.string().optional(), archetype: z.string().optional() }))
    .optional(),
  combat: z.object({ round: z.number().optional() }).nullable().optional(),
  worldState: z.record(z.string(), z.unknown()).optional(),
});

const RequestSchema = z.object({
  recentActions: z.array(ActionRecordSchema).min(1, "At least one action is required"),
  currentState: CurrentStateSchema.optional(),
  worldSummary: z.string().optional(),
  sceneContext: z.string().optional(),
  triggeredBy: z.string().optional(),
  tone: z.string().optional(),
});

// ---------------------------------------------------------------------------
// TypeScript interfaces
// ---------------------------------------------------------------------------

interface ActionRecord {
  toolName: string;
  result: unknown;
  timestamp?: number;
}

interface CharacterSnapshot {
  name?: string;
  archetype?: string;
}

interface CurrentState {
  characters?: Record<string, CharacterSnapshot>;
  combat?: { round?: number } | null;
  worldState?: Record<string, unknown>;
}

interface NarrativeRequestBody {
  recentActions: ActionRecord[];
  currentState?: CurrentState;
  worldSummary?: string;
  sceneContext?: string;
  triggeredBy?: string;
  tone?: string;
}

// ---------------------------------------------------------------------------
// Context message builder
// ---------------------------------------------------------------------------

/**
 * Build the user message containing game context for the narrative request.
 * Mirrors the structure used in narrator.ts buildNarrativePrompt, adapted
 * for the HTTP API shape.
 */
function buildContextMessage(body: NarrativeRequestBody): string {
  const { recentActions, currentState, worldSummary, sceneContext, triggeredBy } = body;
  const lines: string[] = [];

  // World summary
  if (worldSummary) {
    lines.push(`## World Summary\n${worldSummary}`);
  }

  // Scene context
  if (sceneContext) {
    lines.push(`## Scene Context\n${sceneContext}`);
  }

  // Session snapshot
  if (currentState) {
    if (currentState.characters) {
      const characterNames = Object.values(currentState.characters)
        .map((c: CharacterSnapshot) => `${c.name ?? "?"} (${c.archetype ?? "unknown"})`)
        .join(", ");
      if (characterNames) {
        lines.push(`## Party\n${characterNames}`);
      }
    }

    if (currentState.combat) {
      lines.push(
        `## Combat State\nRound ${currentState.combat.round ?? 1}. Active combat in progress.`
      );
    }

    if (currentState.worldState && Object.keys(currentState.worldState).length > 0) {
      const stateKeys = Object.keys(currentState.worldState).slice(0, 5).join(", ");
      lines.push(`## World State\n${stateKeys}`);
    }
  }

  // Recent action history
  const historyLines = recentActions.map((r: ActionRecord, i: number) => {
    const resultStr =
      typeof r.result === "object"
        ? JSON.stringify(r.result).slice(0, 300)
        : String(r.result).slice(0, 300);
    return `${i + 1}. [${r.toolName}] → ${resultStr}`;
  });
  lines.push(`## Recent Actions\n${historyLines.join("\n")}`);

  // Triggering event
  if (triggeredBy) {
    lines.push(`## Current Trigger\nTool just executed: ${triggeredBy}`);
  }

  lines.push(`## Task\nNarrate what just happened based on the context above.`);

  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

/**
 * POST /api/narrative
 *
 * Returns a streaming narrative text response for the given game context.
 * No tools are registered — pure text generation only.
 */
export async function POST(req: Request): Promise<Response> {
  // Authenticate before doing any work — this endpoint triggers a paid
  // LLM call (streamText below), so it must not be reachable without a
  // valid signed session cookie. Same posture as the session action and
  // push/send routes: identify the caller first, reject anonymous ones.
  const identity = await getSessionFromRequest(req);
  if (!identity) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Parse request body
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Validate
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ error: "Invalid request", details: parsed.error.issues }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const data = parsed.data as NarrativeRequestBody;

  try {
    // Build the narrative-only system prompt (no tools)
    const systemPrompt = await buildNarrativeSystemPrompt(data.tone);

    // Build user message with game context
    const contextMessage = buildContextMessage(data);

    console.log(
      `[/api/narrative] Actions: ${data.recentActions.length}, Tone: ${data.tone ?? "none"}, ` +
        `Trigger: ${data.triggeredBy ?? "none"}`
    );

    // Get the AI model
    const model = getModel(undefined, "scene-framer");

    // Stream narrative text — no tools registered
    const result = streamText({
      model,
      system: systemPrompt,
      messages: [{ role: "user", content: contextMessage }],
      maxOutputTokens: 256,
      ...getTelemetryConfig("narrative"),
    });

    return result.toTextStreamResponse();
  } catch (error) {
    // Tie the client-facing response to the server log without ever
    // returning the thrown message (it can carry internal paths, secrets,
    // or provider internals).
    const errorId = randomUUID();
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[/api/narrative] Error (${errorId}):`, error);

    if (isCredentialResolutionError(message)) {
      return new Response(
        JSON.stringify({ error: "AI provider credentials are not configured", errorId }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: "Internal server error", errorId }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
