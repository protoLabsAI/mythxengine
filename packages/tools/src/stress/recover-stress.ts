/**
 * Recover Stress Tool (Shared)
 *
 * Recover stress during rest.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import {
  recoverStress as engineRecover,
  ensureStressTracker,
  type RulesContext,
} from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged } from "../events/emitters.js";

/**
 * Input schema for recover_stress
 */
export const RecoverStressInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character recovering stress"),
  restType: z
    .enum(["short", "long"])
    .describe(
      "Type of rest (defaults: short = 2 stress, long = all stress; the world's stressConfig can change them)"
    ),
  bonuses: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Additional whole-stress recovery from abilities, conditions, or circumstances"),
});

export type RecoverStressInput = z.infer<typeof RecoverStressInputSchema>;

/**
 * Output type for recover_stress
 */
export interface RecoverStressOutput {
  characterId: string;
  characterName: string;
  restType: "short" | "long";
  stress: {
    previous: number;
    current: number;
    max: number;
    /** Recovery never goes below this */
    minimum: number;
    recovered: number;
  };
}

/**
 * Recover stress tool definition
 */
export const recoverStressTool = defineSharedTool({
  name: "recover_stress",
  description:
    "Recover stress during rest. By default a short rest recovers 2 stress and a long rest recovers all of it; the world's stressConfig can change both. Stress never drops below the character's minimum.",
  inputSchema: RecoverStressInputSchema,
  emits: [EventTypes.STRESS_CHANGED],

  handler: async (input, ctx): Promise<RecoverStressOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // The world's stressConfig sets the recovery amounts.
    const rules = (await ctx.getRules(session)) as RulesContext;
    const stressConfig = rules.rules.mechanics.stressConfig;

    // Ensure stress tracker exists, attached before the engine reads it (a
    // new tracker starts at the world's starting stress and minimum)
    const stress = ensureStressTracker(character, stressConfig);
    character.stress = stress;
    const previousStress = stress.current;

    // Execute recovery using engine function
    const result = engineRecover({
      character,
      restType: input.restType,
      bonuses: input.bonuses,
      config: stressConfig,
    });

    // Update character stress
    stress.current = result.newStress;

    // Save session
    await ctx.sessions.save(session);

    // Emit stress changed event
    emitStressChanged(
      ctx.eventBus,
      input.sessionId,
      {
        characterId: input.characterId,
        characterName: character.name,
        previousStress,
        newStress: result.newStress,
        maxStress: stress.max,
        reason: "recovery",
        recovered: result.recovered,
      },
      "recover_stress",
      ctx.currentTurnId
    );

    return {
      characterId: input.characterId,
      characterName: character.name,
      restType: input.restType,
      stress: {
        previous: previousStress,
        current: result.newStress,
        max: stress.max,
        minimum: stress.minimum ?? 0,
        recovered: result.recovered,
      },
    };
  },
});
