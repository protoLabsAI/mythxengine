/**
 * Chat API Route (AI SDK)
 *
 * POST /api/chat
 *
 * Vercel AI SDK v6
 * streamText()-based route. Uses the same shared tools from @rpg-mcp/tools
 * and the same system prompt assembly from @rpg-mcp/prompts.
 *
 * Request body:
 * - messages: AI SDK message array
 * - sessionId: Game session ID
 * - worldPackId?: Active world pack ID
 * - phase?: Game phase override (auto-detected if omitted)
 * - tone?: Session tone for narration adaptation
 * - toolPhase?: Tool phase override (exploration, combat, dialogue)
 *
 * The route:
 * 1. Builds a ToolContext with SQLite-backed session/world managers
 * 2. Converts shared tools to AI SDK format
 * 3. Adds client-side interactive tools (no execute, stream pauses)
 * 4. Assembles the system prompt based on game phase
 * 5. Streams the response with up to 20 tool-call steps
 */

import { streamText, stepCountIs } from "ai";
import { allSharedTools } from "@rpg-mcp/tools";
import { getAnthropicModel } from "@/lib/ai-provider";
import { toAISDKTools } from "@/lib/tool-adapter";
import { getActiveTools, type GamePhase as ToolPhase } from "@/lib/active-tools";
import { getClientTools } from "@/lib/client-tools";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
import { buildSystemPrompt, detectGamePhase, type GamePhase } from "./system-prompt";

/**
 * Map internal game phases to tool-phase categories.
 * The tool selector uses broader categories (exploration, combat, dialogue, world-gen).
 */
function gamePhaseToToolPhase(phase: GamePhase): ToolPhase {
  switch (phase) {
    case "session-selection":
    case "world-creation":
      // During setup, expose exploration tools (session/character management)
      return "exploration";
    case "character-creation":
      return "exploration";
    case "gameplay":
      // Default to exploration; combat/dialogue switching happens at client level
      return "exploration";
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      messages,
      sessionId,
      worldPackId,
      phase: phaseOverride,
      tone,
      toolPhase: toolPhaseOverride,
    } = body;

    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages array is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Filter out system-role messages and [SYSTEM:*] user messages.
    // AI SDK v6's streamText rejects role:"system" in the messages array — system
    // content must go in the `system` parameter. Also filter internal control
    // messages (e.g. [SYSTEM:START], [SYSTEM:SET_PLAY_MODE]).
    const filteredMessages = messages.filter((msg: { role?: string; content?: unknown }) => {
      // Drop system-role messages entirely — they don't belong in the messages array
      if (msg.role === "system") return false;
      if (msg.role !== "user") return true;
      // Check if the message content starts with [SYSTEM:
      if (typeof msg.content === "string") return !msg.content.startsWith("[SYSTEM:");
      if (Array.isArray(msg.content)) {
        return !msg.content.some(
          (part: { type?: string; text?: string }) =>
            part.type === "text" &&
            typeof part.text === "string" &&
            part.text.startsWith("[SYSTEM:")
        );
      }
      return true;
    });

    if (!sessionId || typeof sessionId !== "string") {
      return new Response(JSON.stringify({ error: "sessionId is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Build tool context with SQLite backend
    const toolContext = createSqliteToolContext();

    // Detect game phase (auto-detect from session state or use override)
    let phase: GamePhase;
    if (phaseOverride) {
      phase = phaseOverride as GamePhase;
    } else {
      const session = await toolContext.sessions.get(sessionId);
      phase = detectGamePhase(session, worldPackId);
    }

    // Read play mode from session state
    let playMode: "interactive" | "auto" | undefined;
    try {
      const session = await toolContext.sessions.get(sessionId);
      playMode = (session?.playMode as "interactive" | "auto") ?? undefined;
    } catch {
      // Session may not exist yet
    }

    // Convert all shared tools to AI SDK format
    const allAITools = toAISDKTools(allSharedTools, toolContext);

    // Select phase-appropriate tool subset
    const toolPhase: ToolPhase = toolPhaseOverride || gamePhaseToToolPhase(phase);
    const activeTools = getActiveTools(allAITools, toolPhase);

    // Merge in client-side interactive tools (no execute = stream pauses)
    const clientTools = getClientTools();
    const tools = { ...activeTools, ...clientTools };

    // Build the system prompt
    const systemPrompt = await buildSystemPrompt({
      sessionId,
      worldPackId,
      phase,
      tone,
      playMode,
    });

    console.log(
      `[/api/chat] Session: ${sessionId}, Phase: ${phase}, Tool phase: ${toolPhase}, Tools: ${Object.keys(tools).length}, Messages: ${filteredMessages.length}`
    );

    // Get the AI model
    const model = getAnthropicModel();

    // Stream the response
    const result = streamText({
      model,
      system: systemPrompt,
      messages: filteredMessages,
      tools,
      stopWhen: stepCountIs(20),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error("[/api/chat] Error:", error);

    const message = error instanceof Error ? error.message : "Unknown error";
    const status = message.includes("ANTHROPIC_API_KEY") ? 503 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
