/**
 * Plain Chat API Route (AI SDK)
 *
 * POST /api/plain-chat
 *
 * A lightweight chat endpoint for general conversation without game session
 * context. Used by the /chat page for standalone AI chat.
 *
 * Request body:
 * - messages: AI SDK message array
 *
 * No sessionId, worldPackId, or game tools required.
 */

import { streamText } from "ai";
import { getModel } from "@/lib/ai-provider";
import { getTelemetryConfig } from "@/lib/langfuse";

const SYSTEM_PROMPT = `You are MythxEngine Assistant, a helpful AI companion for tabletop RPG players and game masters.

You can help with:
- Brainstorming world-building ideas, NPCs, quests, and encounters
- Rules clarifications and mechanic suggestions
- Creative writing for game narratives and dialogue
- Session planning and adventure design
- Character backstory development

Keep responses concise and engaging. Use markdown formatting when it helps readability.
When discussing game concepts, draw on classic TTRPG traditions while being open to creative homebrew ideas.`;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages array is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const model = getModel(undefined, "orchestrator");

    // DefaultChatTransport sends UIMessage[] with parts array.
    // streamText expects ModelMessage[] with content string/array.
    // Convert UI format to model format.
    const modelMessages = messages.map(
      (msg: { role: string; parts?: { type: string; text?: string }[]; content?: string }) => ({
        role: msg.role as "user" | "assistant",
        content: msg.parts
          ? msg.parts
              .filter((p: { type: string }) => p.type === "text")
              .map((p: { text?: string }) => p.text ?? "")
              .join("")
          : (msg.content ?? ""),
      })
    );

    const result = streamText({
      model,
      system: SYSTEM_PROMPT,
      messages: modelMessages,
      ...getTelemetryConfig("chat-plain"),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error("[/api/plain-chat] Error:", error);

    const message = error instanceof Error ? error.message : "Unknown error";
    const isCredentialError =
      message.startsWith("[ai-provider] No ") ||
      message.includes("ANTHROPIC_API_KEY") ||
      message.includes("OPENAI_API_KEY");
    const status = isCredentialError ? 503 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
