/**
 * CMS Workflow Tools
 *
 * LangChain tools for agent-to-CMS communication.
 * These tools use HTTP to interact with PayloadCMS via the
 * /api/tools/execute endpoint.
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { executePayloadTool } from "./payload-executor.js";

/**
 * Context passed to CMS tools at runtime
 */
export interface CMSToolContext {
  /** Base URL of the CMS API */
  apiBaseUrl: string;
  /** Session ID (if applicable) */
  sessionId?: string;
}

/**
 * Create CMS workflow tools bound to a context
 *
 * @param getContext - Function that returns the current context
 * @returns Array of LangChain tools
 */
export function createCMSWorkflowTools(
  getContext: () => CMSToolContext
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any[] {
  // Note: Return type uses any[] to avoid TS2589 (excessively deep type instantiation)
  // This is a known issue with LangChain's DynamicStructuredTool generic types in tsgo
  // Cast the constructor to any to prevent tsgo from recursively instantiating deep generic types
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const DST = DynamicStructuredTool as any;
  return [
    // Query session state from CMS
    new DST({
      name: "query_session_state",
      description:
        "Get the current session state from the CMS database. Use this to understand the current game state.",
      schema: z.object({
        sessionId: z.string().describe("Session ID to query"),
      }),
      func: async ({ sessionId }: { sessionId: string }) => {
        const ctx = getContext();
        const result = await executePayloadTool(
          ctx.apiBaseUrl,
          sessionId,
          "get_session",
          { sessionId }
        );
        return JSON.stringify(result.result);
      },
    }),

    // Create a new session
    new DST({
      name: "create_session",
      description: "Create a new game session in the CMS database.",
      schema: z.object({
        name: z.string().optional().describe("Optional session name"),
        worldPackId: z.string().optional().describe("World pack to use"),
      }),
      func: async ({ name, worldPackId }: { name?: string; worldPackId?: string }) => {
        const ctx = getContext();
        const sessionId = crypto.randomUUID();
        const result = await executePayloadTool(
          ctx.apiBaseUrl,
          sessionId,
          "create_session",
          { sessionId, name, worldPackId }
        );
        return JSON.stringify(result.result);
      },
    }),

    // Add a chat message to the session
    new DST({
      name: "add_chat_message",
      description:
        "Add a message to the session chat history. Persisted in the CMS.",
      schema: z.object({
        sessionId: z.string().describe("Session ID"),
        text: z.string().describe("Message content"),
        type: z
          .enum(["roleplay", "narrative", "npc", "system", "ooc"])
          .describe("Message type"),
        actorId: z.string().describe("Who sent the message (character ID, 'gm', etc.)"),
      }),
      func: async ({ sessionId, text, type, actorId }: { sessionId: string; text: string; type: string; actorId: string }) => {
        const ctx = getContext();
        // Direct API call to messages collection
        const response = await fetch(`${ctx.apiBaseUrl}/api/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            text,
            type,
            actorId,
            timestamp: new Date().toISOString(),
          }),
        });

        if (!response.ok) {
          throw new Error(`Failed to add message: ${response.statusText}`);
        }

        return JSON.stringify(await response.json());
      },
    }),

    // Get chat history for a session
    new DST({
      name: "get_chat_history",
      description: "Get recent chat messages for a session.",
      schema: z.object({
        sessionId: z.string().describe("Session ID"),
        limit: z.number().optional().default(50).describe("Max messages to return"),
      }),
      func: async ({ sessionId, limit }: { sessionId: string; limit?: number }) => {
        const ctx = getContext();
        const response = await fetch(
          `${ctx.apiBaseUrl}/api/messages?where[sessionId][equals]=${sessionId}&limit=${limit}&sort=-timestamp`
        );

        if (!response.ok) {
          throw new Error(`Failed to get messages: ${response.statusText}`);
        }

        const data = (await response.json()) as { docs: unknown[] };
        return JSON.stringify(data.docs);
      },
    }),

    // Query world pack info
    new DST({
      name: "query_world_pack",
      description: "Get information about a world pack from the CMS.",
      schema: z.object({
        packId: z.string().describe("World pack ID"),
        includeFull: z
          .boolean()
          .optional()
          .default(false)
          .describe("Include full compiled data"),
      }),
      func: async ({ packId, includeFull }: { packId: string; includeFull?: boolean }) => {
        const ctx = getContext();
        const response = await fetch(
          `${ctx.apiBaseUrl}/api/worlds?where[packId][equals]=${packId}&limit=1`
        );

        if (!response.ok) {
          throw new Error(`Failed to get world pack: ${response.statusText}`);
        }

        const data = (await response.json()) as { docs: Array<{ compiled?: unknown; id: string; [key: string]: unknown }> };
        if (data.docs.length === 0) {
          return JSON.stringify({ error: "World pack not found" });
        }

        const world = data.docs[0];
        if (!includeFull) {
          // Return summary without full compiled data
          const { compiled: _compiled, ...summary } = world;
          return JSON.stringify(summary);
        }

        return JSON.stringify(world);
      },
    }),

    // Update world generation progress
    new DST({
      name: "update_world_gen_progress",
      description:
        "Update the generation progress for a world pack. Publishes to event bus.",
      schema: z.object({
        packId: z.string().describe("World pack ID"),
        phase: z
          .enum(["seed", "wave1", "wave2", "assembly", "complete", "error"])
          .describe("Current generation phase"),
        progress: z.number().min(0).max(100).describe("Progress percentage"),
        error: z.string().optional().describe("Error message if phase is error"),
      }),
      func: async ({ packId, phase, progress, error }: { packId: string; phase: string; progress: number; error?: string }) => {
        const ctx = getContext();

        // Find and update the world
        const findResponse = await fetch(
          `${ctx.apiBaseUrl}/api/worlds?where[packId][equals]=${packId}&limit=1`
        );

        if (!findResponse.ok) {
          throw new Error(`Failed to find world: ${findResponse.statusText}`);
        }

        const findData = (await findResponse.json()) as { docs: Array<{ id: string }> };
        if (findData.docs.length === 0) {
          // Create the world if it doesn't exist
          const createResponse = await fetch(`${ctx.apiBaseUrl}/api/worlds`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              packId,
              name: `World ${packId.slice(0, 8)}`,
              generationPhase: phase,
              generationProgress: progress,
              generationError: error,
              status: "generating",
            }),
          });

          if (!createResponse.ok) {
            throw new Error(`Failed to create world: ${createResponse.statusText}`);
          }

          return JSON.stringify(await createResponse.json());
        }

        // Update existing world
        const world = findData.docs[0];
        const updateResponse = await fetch(
          `${ctx.apiBaseUrl}/api/worlds/${world.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              generationPhase: phase,
              generationProgress: progress,
              generationError: error,
              status: phase === "complete" ? "draft" : "generating",
            }),
          }
        );

        if (!updateResponse.ok) {
          throw new Error(`Failed to update world: ${updateResponse.statusText}`);
        }

        return JSON.stringify(await updateResponse.json());
      },
    }),
  ];
}
