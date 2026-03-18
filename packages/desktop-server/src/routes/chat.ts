/**
 * Chat Routes
 *
 * POST /api/chat         — Game chat with tools
 * POST /api/chat/world-gen — World generation chat
 * POST /api/plain-chat   — Standalone chat (no game context)
 */

import { Router, type Request, type Response } from "express";
import { Readable } from "stream";
import { streamText, stepCountIs } from "ai";
import { allSharedTools } from "@rpg-mcp/tools";
import type { ToolContext } from "@rpg-mcp/types";
import { getAnthropicModel } from "../lib/ai-provider.js";
import { toAISDKTools } from "../lib/tool-adapter.js";
import { getActiveTools, type ToolPhase } from "../lib/active-tools.js";
import { getClientTools } from "../lib/client-tools.js";
import {
  buildSystemPrompt,
  buildWorldGenSystemPrompt,
  detectGamePhase,
  type GamePhase,
} from "../lib/system-prompt.js";

function gamePhaseToToolPhase(phase: GamePhase): ToolPhase {
  switch (phase) {
    case "session-selection":
    case "world-creation":
    case "character-creation":
    case "gameplay":
      return "exploration";
  }
}

/**
 * Pipe a Web Response (from AI SDK) to an Express Node.js response.
 * Copies status, headers, and streams the body.
 */
async function pipeWebResponseToExpress(
  webResponse: globalThis.Response,
  expressRes: Response
): Promise<void> {
  expressRes.status(webResponse.status);
  webResponse.headers.forEach((value, key) => {
    expressRes.setHeader(key, value);
  });

  if (!webResponse.body) {
    expressRes.end();
    return;
  }

  const reader = webResponse.body.getReader();
  const nodeStream = new Readable({
    async read() {
      const { done, value } = await reader.read();
      if (done) {
        this.push(null);
      } else {
        this.push(Buffer.from(value));
      }
    },
  });

  nodeStream.pipe(expressRes);
}

const PLAIN_CHAT_SYSTEM_PROMPT = `You are MythxEngine Assistant, a helpful AI companion for tabletop RPG players and game masters.

You can help with:
- Brainstorming world-building ideas, NPCs, quests, and encounters
- Rules clarifications and mechanic suggestions
- Creative writing for game narratives and dialogue
- Session planning and adventure design
- Character backstory development

Keep responses concise and engaging. Use markdown formatting when it helps readability.
When discussing game concepts, draw on classic TTRPG traditions while being open to creative homebrew ideas.`;

export function createChatRouter(toolContext: ToolContext): Router {
  const router = Router();

  // POST /api/chat — Main game chat
  router.post("/chat", async (req: Request, res: Response) => {
    try {
      const {
        messages,
        sessionId,
        worldPackId,
        phase: phaseOverride,
        tone,
        toolPhase: toolPhaseOverride,
      } = req.body;

      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ error: "messages array is required" });
        return;
      }
      if (!sessionId || typeof sessionId !== "string") {
        res.status(400).json({ error: "sessionId is required" });
        return;
      }

      // Detect game phase
      let phase: GamePhase;
      if (phaseOverride) {
        phase = phaseOverride as GamePhase;
      } else {
        const session = await toolContext.sessions.get(sessionId);
        phase = detectGamePhase(session, worldPackId);
      }

      // Convert shared tools to AI SDK format
      const allAITools = toAISDKTools(allSharedTools, toolContext);

      // Select phase-appropriate tool subset
      const toolPhase: ToolPhase = toolPhaseOverride || gamePhaseToToolPhase(phase);
      const activeTools = getActiveTools(allAITools, toolPhase);

      // Merge in client-side interactive tools
      const clientTools = getClientTools();
      const tools = { ...activeTools, ...clientTools };

      // Build system prompt
      const systemPrompt = await buildSystemPrompt({
        sessionId,
        worldPackId,
        phase,
        tone,
      });

      console.log(
        `[/api/chat] Session: ${sessionId}, Phase: ${phase}, Tool phase: ${toolPhase}, Tools: ${Object.keys(tools).length}`
      );

      const model = getAnthropicModel();

      const result = streamText({
        model,
        system: systemPrompt,
        messages,
        tools,
        stopWhen: stepCountIs(20),
      });

      const webResponse = result.toUIMessageStreamResponse();
      await pipeWebResponseToExpress(webResponse, res);
    } catch (error) {
      console.error("[/api/chat] Error:", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      const status = message.includes("ANTHROPIC_API_KEY") ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  // POST /api/chat/world-gen — World generation chat
  router.post("/chat/world-gen", async (req: Request, res: Response) => {
    try {
      const { messages, sessionId, campaignSeed, tier = "medium" } = req.body;

      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ error: "messages array is required" });
        return;
      }
      if (!sessionId || typeof sessionId !== "string") {
        res.status(400).json({ error: "sessionId is required" });
        return;
      }
      if (!campaignSeed || typeof campaignSeed !== "string") {
        res.status(400).json({ error: "campaignSeed is required" });
        return;
      }

      const allAITools = toAISDKTools(allSharedTools, toolContext);
      const tools = getActiveTools(allAITools, "world-gen");

      const systemPrompt = await buildWorldGenSystemPrompt(sessionId, campaignSeed, tier);

      console.log(
        `[/api/chat/world-gen] Session: ${sessionId}, Tier: ${tier}, Tools: ${Object.keys(tools).length}`
      );

      const model = getAnthropicModel();

      const result = streamText({
        model,
        system: systemPrompt,
        messages,
        tools,
        stopWhen: stepCountIs(30),
      });

      const webResponse = result.toUIMessageStreamResponse();
      await pipeWebResponseToExpress(webResponse, res);
    } catch (error) {
      console.error("[/api/chat/world-gen] Error:", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      const status = message.includes("ANTHROPIC_API_KEY") ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  // POST /api/plain-chat — Standalone chat (no game context)
  router.post("/plain-chat", async (req: Request, res: Response) => {
    try {
      const { messages } = req.body;

      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ error: "messages array is required" });
        return;
      }

      const model = getAnthropicModel();

      // Convert UI message format to model format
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
        system: PLAIN_CHAT_SYSTEM_PROMPT,
        messages: modelMessages,
      });

      const webResponse = result.toUIMessageStreamResponse();
      await pipeWebResponseToExpress(webResponse, res);
    } catch (error) {
      console.error("[/api/plain-chat] Error:", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      const status = message.includes("ANTHROPIC_API_KEY") ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  return router;
}
