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
 * - messages: AI SDK UIMessage array (from useChat's DefaultChatTransport)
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
 * 5. Converts UIMessages → ModelMessages (critical for v6 compatibility)
 * 6. Streams the response with up to 20 tool-call steps
 */

import { streamText, stepCountIs, convertToModelMessages } from "ai";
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
      return "exploration";
    case "character-creation":
      return "exploration";
    case "gameplay":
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

    // Filter UIMessages: drop system-role and [SYSTEM:*] user messages.
    // Messages arrive in UIMessage format (parts[]) from DefaultChatTransport.
    const filteredUIMessages = messages.filter(
      (msg: { role?: string; parts?: Array<{ type?: string; text?: string }> }) => {
        // Drop system-role messages — they don't belong in the messages array
        if (msg.role === "system") return false;
        // Drop [SYSTEM:*] user messages (internal control messages)
        if (msg.role === "user" && msg.parts) {
          const textPart = msg.parts.find((p) => p.type === "text");
          if ((textPart as { text?: string })?.text?.startsWith("[SYSTEM:")) return false;
        }
        return true;
      }
    );

    // Convert UIMessage[] → ModelMessage[] for streamText.
    // DefaultChatTransport sends UIMessage format (with parts, id, etc.) but
    // streamText expects ModelMessage format (with content as string/array).
    const modelMessages = await convertToModelMessages(filteredUIMessages, { tools });

    // Anthropic requires conversations to end with a user message.
    // If the conversation ends with assistant/tool messages (e.g. after a tool
    // call loop or restored history), append a continuation prompt instead of
    // stripping context — deleting trailing messages destroys conversation history.
    if (modelMessages.length === 0) {
      modelMessages.push({ role: "user", content: "Continue." });
    } else if (modelMessages[modelMessages.length - 1].role !== "user") {
      modelMessages.push({ role: "user", content: "Continue." });
    }

    console.log(
      `[/api/chat] Session: ${sessionId}, Phase: ${phase}, Tools: ${Object.keys(tools).length}, UIMessages: ${filteredUIMessages.length}, ModelMessages: ${modelMessages.length}`
    );

    // Get the AI model
    const model = getAnthropicModel();

    // Stream the response
    const result = streamText({
      model,
      system: systemPrompt,
      messages: modelMessages,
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
