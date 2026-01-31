/**
 * Get Relationship Tool (Shared)
 *
 * Get an NPC's current attitude and interaction history with the party.
 */

import { z } from "zod";
import { defineSharedTool, type GameTime } from "@rpg-mcp/types";

/**
 * Input schema for get_relationship
 */
export const GetRelationshipInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  npcId: z.string().describe("NPC ID"),
});

export type GetRelationshipInput = z.infer<typeof GetRelationshipInputSchema>;

/**
 * Attitude type
 */
type Attitude = "hostile" | "unfriendly" | "neutral" | "friendly" | "allied";

/**
 * Get relationship summary text
 */
function getAttitudeSummary(attitude: Attitude): string {
  switch (attitude) {
    case "hostile":
      return "Actively antagonistic, may attack or sabotage";
    case "unfriendly":
      return "Distrustful, uncooperative, may withhold help";
    case "neutral":
      return "No strong feelings, will deal fairly";
    case "friendly":
      return "Positive disposition, inclined to help";
    case "allied":
      return "Strong bond, will go out of their way to assist";
  }
}

/**
 * Format game time as human-readable string
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Output type for get_relationship
 */
export interface GetRelationshipOutput {
  exists: boolean;
  npcId?: string;
  npcName?: string;
  attitude?: Attitude;
  attitudeSummary?: string;
  history?: Array<{
    timestamp: string;
    interaction: string;
    impact: string;
  }>;
  knows?: string[];
  owes?: string[];
  fears?: string[];
  wants?: string[];
  characterAttitudes?: Record<string, Attitude>;
  message?: string;
  hint?: string;
}

/**
 * Get relationship tool definition
 */
export const getRelationshipTool = defineSharedTool({
  name: "get_relationship",
  description:
    "Get an NPC's current attitude and interaction history with the party.",
  inputSchema: GetRelationshipInputSchema,

  handler: async (input, ctx): Promise<GetRelationshipOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.relationships || !session.relationships[input.npcId]) {
      return {
        exists: false,
        message: `No relationship tracked for NPC: ${input.npcId}`,
        hint: "Use initialize_relationship or update_relationship to start tracking",
      };
    }

    const rel = session.relationships[input.npcId];

    return {
      exists: true,
      npcId: rel.npcId,
      npcName: rel.npcName,
      attitude: rel.attitude,
      attitudeSummary: getAttitudeSummary(rel.attitude),
      history: rel.history.map((h) => ({
        timestamp: formatGameTime(h.timestamp),
        interaction: h.interaction,
        impact: h.impact,
      })),
      knows: rel.knows,
      owes: rel.owes,
      fears: rel.fears,
      wants: rel.wants,
      characterAttitudes: rel.characterAttitudes,
    };
  },
});
