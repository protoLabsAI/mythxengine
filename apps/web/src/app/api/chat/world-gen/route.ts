/**
 * World Generation Chat Route (AI SDK)
 *
 * POST /api/chat/world-gen
 *
 * Separate route for world generation with a specialized system prompt
 * and tool set. Uses the World Gen Coordinator prompt and only exposes
 * generation-related tools.
 *
 * Request body:
 * - messages: AI SDK message array
 * - sessionId: Generation session ID
 * - campaignSeed: Creative concept for the world
 * - tier?: World size tier (small, medium, large) - default: medium
 *
 * This route uses stepCountIs(30) since world generation involves many
 * sequential tool calls (seed -> content types -> assembly).
 */

import { streamText, stepCountIs, convertToModelMessages } from "ai";
import { allSharedTools } from "@mythxengine/tools";
import { getModel } from "@/lib/ai-provider";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { toAISDKTools } from "@/lib/tool-adapter";
import { getActiveTools } from "@/lib/active-tools";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
import { buildWorldGenSystemPrompt } from "@mythxengine/agents/system-prompt";
import { getTelemetryConfig } from "@/lib/langfuse";
import { requireLicense } from "@/lib/license/server";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  // License gate — world-gen-specific chat. PAID-ONLY (no quota
  // fallback) by design: the chat flow drives generation through
  // tool calls that write packs without going through
  // /api/generate/start, so the pack-derived quota receipt
  // (`world_packs.quota_gate`) is never stamped. Letting demo
  // users in here would let them generate unlimited worlds for
  // free. Demo's one slot lives at /api/generate/start (the
  // canonical /generate UX path); chat-driven generation stays
  // license-only.
  const gate = await requireLicense(req, "generate_new_world");
  if (gate instanceof NextResponse) return gate;

  try {
    const body = await req.json();
    const { messages, sessionId, campaignSeed, tier = "medium" } = body;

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

    if (!campaignSeed || typeof campaignSeed !== "string") {
      return new Response(JSON.stringify({ error: "campaignSeed is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Validate tier against the supported union — req.json() is untrusted.
    const validTier: "small" | "medium" | "large" =
      tier === "small" || tier === "large" ? tier : "medium";

    // Build tool context with SQLite backend
    const toolContext = createSqliteToolContext();

    // Convert all shared tools to AI SDK format, then filter to world-gen phase
    const allAITools = toAISDKTools(allSharedTools, toolContext);
    const tools = getActiveTools(allAITools, "world-gen");

    // Build world gen system prompt
    const systemPrompt = await buildWorldGenSystemPrompt(sessionId, campaignSeed, validTier);

    // Filter UIMessages: drop system-role and [SYSTEM:*] user messages.
    // Messages arrive in UIMessage format (parts[]) from DefaultChatTransport.
    const filteredUIMessages = messages.filter(
      (msg: { role?: string; parts?: Array<{ type?: string; text?: string }> }) => {
        if (msg.role === "system") return false;
        if (msg.role === "user" && msg.parts) {
          const textPart = msg.parts.find((p) => p.type === "text");
          if ((textPart as { text?: string })?.text?.startsWith("[SYSTEM:")) return false;
        }
        return true;
      }
    );

    // Convert UIMessage[] → ModelMessage[] for streamText.
    // streamText expects ModelMessage format (with content as string/array),
    // not UIMessage format (with parts, id, etc.).
    const modelMessages = await convertToModelMessages(filteredUIMessages, { tools });

    console.log(
      `[/api/chat/world-gen] Session: ${sessionId}, Tier: ${tier}, Tools: ${Object.keys(tools).length}, UIMessages: ${filteredUIMessages.length}, ModelMessages: ${modelMessages.length}`
    );

    // Get the AI model
    const model = getModel(undefined, "world-generator");

    // Stream the response with higher step count for generation workflow
    const result = streamText({
      model,
      system: systemPrompt,
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(30),
      ...getTelemetryConfig("chat-worldgen", { sessionId }),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error("[/api/chat/world-gen] Error:", error);

    const message = error instanceof Error ? error.message : "Unknown error";
    const status = isCredentialResolutionError(message) ? 503 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
