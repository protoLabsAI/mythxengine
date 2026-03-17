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

import { streamText, stepCountIs } from "ai";
import { getPayload } from "payload";
import config from "@payload-config";
import { allSharedTools } from "@rpg-mcp/tools";
import { getAnthropicModel } from "@/lib/ai-provider";
import { toAISDKTools } from "@/lib/tool-adapter";
import { getActiveTools } from "@/lib/active-tools";
import { createPayloadToolContext } from "@/lib/payload-tool-context";
import { buildWorldGenSystemPrompt } from "../system-prompt";

export async function POST(req: Request) {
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

    // Initialize Payload for database access
    const payload = await getPayload({ config });

    // Build tool context with PayloadCMS backend
    const toolContext = createPayloadToolContext(payload);

    // Convert all shared tools to AI SDK format, then filter to world-gen phase
    const allAITools = toAISDKTools(allSharedTools, toolContext);
    const tools = getActiveTools(allAITools, "world-gen");

    // Build world gen system prompt
    const systemPrompt = await buildWorldGenSystemPrompt(sessionId, campaignSeed, tier);

    console.log(
      `[/api/chat/world-gen] Session: ${sessionId}, Tier: ${tier}, Tools: ${Object.keys(tools).length}`
    );

    // Get the AI model
    const model = getAnthropicModel();

    // Stream the response with higher step count for generation workflow
    const result = streamText({
      model,
      system: systemPrompt,
      messages,
      tools,
      stopWhen: stepCountIs(30),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error("[/api/chat/world-gen] Error:", error);

    const message = error instanceof Error ? error.message : "Unknown error";
    const status = message.includes("ANTHROPIC_API_KEY") ? 503 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
