/**
 * Start Combat Tool (Shared)
 *
 * Initialize combat with characters and enemies.
 */

import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";

/**
 * Input schema for start_combat
 */
export const StartCombatInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterIds: z
    .array(z.string())
    .describe("Character IDs participating in combat"),
  enemyIds: z.array(z.string()).describe("Enemy IDs participating in combat"),
});

export type StartCombatInput = z.infer<typeof StartCombatInputSchema>;

/**
 * Output type for start_combat
 */
export interface StartCombatOutput {
  message: string;
  combatants: {
    characters: string[];
    enemies: string[];
  };
  hint: string;
}

/**
 * Helper to get a combatant by ID
 */
function getCombatant(
  session: {
    characters: Record<string, { id: string; name: string }>;
    enemies: Record<string, { id: string; name: string }>;
  },
  id: string
): { id: string; name: string } | null {
  return session.characters[id] || session.enemies[id] || null;
}

/**
 * Start combat tool definition
 */
export const startCombatTool = defineSharedTool({
  name: "start_combat",
  description: "Initialize combat with characters and enemies",
  inputSchema: StartCombatInputSchema,
  emits: [EventTypes.COMBAT_STARTED],

  handler: async (input, ctx): Promise<StartCombatOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (session.combat?.active) {
      throw new Error("Combat is already active. End current combat first.");
    }

    // Validate all combatants exist
    const allIds = [...input.characterIds, ...input.enemyIds];
    for (const id of allIds) {
      if (!getCombatant(session, id)) {
        throw new Error(`Combatant not found: ${id}`);
      }
    }

    // Initialize combat state
    session.combat = {
      active: true,
      round: 0,
      turnOrder: allIds,
      currentTurnId: "",
      turnIndex: -1,
    };

    await ctx.sessions.save(session);

    // Emit combat started event
    emitCombatEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.COMBAT_STARTED,
      {
        characterIds: input.characterIds,
        enemyIds: input.enemyIds,
      },
      "start_combat"
    );

    return {
      message: "Combat started",
      combatants: {
        characters: input.characterIds,
        enemies: input.enemyIds,
      },
      hint: "Use roll_initiative to determine turn order",
    };
  },
});
