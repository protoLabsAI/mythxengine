/**
 * Apply Damage Tool (Shared)
 *
 * Apply damage directly to a combatant (bypassing attack roll).
 */

import { z } from "zod";
import { defineSharedTool, type Character, type Enemy } from "@rpg-mcp/types";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";

/**
 * Input schema for apply_damage
 */
export const ApplyDamageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  targetId: z.string().describe("Target combatant ID"),
  amount: z.number().describe("Damage amount"),
});

export type ApplyDamageInput = z.infer<typeof ApplyDamageInputSchema>;

/**
 * Output type for apply_damage
 */
export interface ApplyDamageOutput {
  target: string;
  damage: number;
  hp: {
    previous: number;
    current: number;
    max: number;
  };
  defeated: boolean;
}

/**
 * Helper to get a combatant by ID
 */
function getCombatant(
  session: {
    characters: Record<string, Character>;
    enemies: Record<string, Enemy>;
  },
  id: string
): Character | Enemy | null {
  return session.characters[id] || session.enemies[id] || null;
}

/**
 * Apply damage tool definition
 */
export const applyDamageTool = defineSharedTool({
  name: "apply_damage",
  description: "Apply damage directly to a combatant (bypassing attack roll)",
  inputSchema: ApplyDamageInputSchema,
  emits: [EventTypes.DAMAGE_TAKEN],

  handler: async (input, ctx): Promise<ApplyDamageOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const target = getCombatant(session, input.targetId);
    if (!target) {
      throw new Error(`Target not found: ${input.targetId}`);
    }

    const previousHp = target.hp.current;
    target.hp.current = Math.max(0, target.hp.current - input.amount);
    await ctx.sessions.save(session);

    // Emit damage taken event
    emitCombatEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.DAMAGE_TAKEN,
      {
        targetId: input.targetId,
        targetName: target.name,
        damage: input.amount,
        previousHp,
        currentHp: target.hp.current,
        defeated: target.hp.current <= 0,
      },
      "apply_damage"
    );

    return {
      target: target.name,
      damage: input.amount,
      hp: {
        previous: previousHp,
        current: target.hp.current,
        max: target.hp.max,
      },
      defeated: target.hp.current <= 0,
    };
  },
});
