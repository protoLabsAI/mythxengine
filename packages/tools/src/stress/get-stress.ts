/**
 * Get Stress Tool (Shared)
 *
 * Get a character's current stress level.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { ensureStressTracker, getFitd, type RulesContext } from "@mythxengine/engine";

/**
 * Input schema for get_stress
 */
export const GetStressInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character ID"),
});

export type GetStressInput = z.infer<typeof GetStressInputSchema>;

/**
 * Output type for get_stress
 */
export interface GetStressOutput {
  character: string;
  stress: {
    current: number;
    max: number;
    /** Rest and recovery never take stress below this */
    minimum: number;
  };
  trauma: string[];
  atRisk: boolean;
  canPushSafely: boolean;
  hint: string;
}

/**
 * Get stress tool definition
 */
export const getStressTool = defineSharedTool({
  name: "get_stress",
  description:
    "Get a character's current stress level, trauma status, and whether they can safely push.",
  inputSchema: GetStressInputSchema,
  emits: [],

  handler: async (input, ctx): Promise<GetStressOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // The world's stressConfig sets the max for a new tracker and the push cost.
    const rules = (await ctx.getRules(session)) as RulesContext;
    const stressConfig = rules.rules.mechanics.stressConfig;

    // Ensure stress tracker exists
    const stress = ensureStressTracker(character, stressConfig);

    // Check if pushing would trigger trauma (never safe where it isn't allowed)
    const canPush = getFitd(rules).stressSpends;
    const canPushSafely = canPush && stress.current + stressConfig.pushCost <= stress.max;
    // At risk if at max stress
    const atRisk = stress.current >= stress.max;
    const traumaObjects = character.trauma ?? [];
    const traumaNames = traumaObjects.map((t) => t.name);

    // Generate human-readable hint. Bands scale with the tracker's max
    // (a max of 9 gives the original 7 and 4).
    const severeAt = Math.ceil(stress.max * 0.75);
    const pressureAt = Math.ceil(stress.max * 0.4);
    let hint: string;
    const penalty = stressConfig.model === "penalty";
    if (atRisk) {
      hint = !penalty
        ? `${character.name} is at maximum stress! Any stress gain will trigger trauma.`
        : stressConfig.overflow === "reduce_ability"
          ? `${character.name} is at maximum stress! More stress comes off an ability instead.`
          : `${character.name} is at maximum stress.`;
    } else if (stress.current >= severeAt) {
      hint = `${character.name} is under severe stress (${stress.current}/${stress.max}).${canPush ? " Pushing is risky." : ""}`;
    } else if (stress.current >= pressureAt) {
      hint = `${character.name} is feeling the pressure (${stress.current}/${stress.max}).`;
    } else if (stress.current > 0) {
      hint = `${character.name} has some stress (${stress.current}/${stress.max}).`;
    } else {
      hint = `${character.name} is calm and composed.`;
    }

    if (stress.minimum) {
      hint += ` Minimum stress ${stress.minimum}.`;
    }
    if (traumaNames.length > 0) {
      hint += ` Traumas: ${traumaNames.join(", ")}.`;
    }

    return {
      character: character.name,
      stress: {
        current: stress.current,
        max: stress.max,
        minimum: stress.minimum ?? 0,
      },
      trauma: traumaNames,
      atRisk,
      canPushSafely,
      hint,
    };
  },
});
