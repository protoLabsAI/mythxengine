/**
 * Create Session Tool
 */

import { z } from "zod";
import {
  defineSharedTool,
  createEmptySession,
  SessionAlreadyExistsError,
} from "@mythxengine/types";

export const CreateSessionInputSchema = z.object({
  sessionId: z.string().describe("Unique session ID"),
  name: z.string().describe("Session name"),
  worldPackId: z
    .string()
    .describe("World pack ID (required - every session must belong to a world)"),
  seed: z.number().optional().describe("RNG seed for determinism"),
});

export interface CreateSessionOutput {
  sessionId: string;
  name: string;
  worldPackId: string;
  createdAt: string;
  rngSeed: number;
}

export const createSessionTool = defineSharedTool({
  name: "create_session",
  description: "Create a new game session, optionally associated with a world pack.",
  inputSchema: CreateSessionInputSchema,
  handler: async (input, ctx): Promise<CreateSessionOutput> => {
    // Verify world pack exists
    const pack = await ctx.worldPacks.get(input.worldPackId);
    if (!pack) {
      throw new Error(`World pack not found: ${input.worldPackId}`);
    }

    // Create new session linked to world
    const session = createEmptySession(input.sessionId, input.name);
    session.worldPackId = input.worldPackId;

    // Set custom seed if provided
    if (input.seed !== undefined) {
      session.rng.seed = input.seed;
      session.rng.cursor = 0;
    }

    // create(), not save(): the primary key is what makes this exclusive.
    // Reading first and then writing leaves a window where two callers
    // both see "no such session" and the second one overwrites the first.
    try {
      await ctx.sessions.create(session);
    } catch (err) {
      if (err instanceof SessionAlreadyExistsError) {
        throw new Error(`Session already exists: ${input.sessionId}`);
      }
      throw err;
    }

    return {
      sessionId: session.metadata.id,
      name: session.metadata.name,
      worldPackId: input.worldPackId,
      createdAt: session.metadata.createdAt,
      rngSeed: session.rng.seed,
    };
  },
});
