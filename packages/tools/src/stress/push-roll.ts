/**
 * Push Roll Tool (Shared)
 *
 * Spend stress for a bonus die after a failed or partial roll.
 */

import { z } from "zod";
import { defineSharedTool, type Trauma } from "@mythxengine/types";
import { createRNG, pushRoll as enginePushRoll, ensureStressTracker } from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged, emitTraumaGained } from "../events/emitters.js";

/**
 * Input schema for push_roll
 */
export const PushRollInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character spending stress to push"),
  originalRoll: z.number().describe("The original roll total to add bonus to"),
  originalMargin: z.number().describe("The original margin (roll - difficulty)"),
});

export type PushRollInput = z.infer<typeof PushRollInputSchema>;

/**
 * Output type for push_roll
 */
export interface PushRollOutput {
  characterId: string;
  characterName: string;
  bonus: number;
  bonusRoll: {
    expression: string;
    total: number;
    rolls: number[];
  };
  newTotal: number;
  newMargin: number;
  stress: {
    previous: number;
    current: number;
    max: number;
    cost: number;
  };
  traumaTriggered: boolean;
  trauma?: string;
}

/**
 * Push roll tool definition
 */
export const pushRollTool = defineSharedTool({
  name: "push_roll",
  description:
    "Spend 2 stress to add +1d6 bonus to a failed or partial roll. Can trigger trauma if stress exceeds max.",
  inputSchema: PushRollInputSchema,
  emits: [EventTypes.STRESS_CHANGED, EventTypes.TRAUMA_GAINED],

  handler: async (input, ctx): Promise<PushRollOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // Ensure stress tracker exists
    const stress = ensureStressTracker(character);
    const previousStress = stress.current;

    // Create RNG from session state
    const rng = createRNG(session.rng);

    // Execute push using engine function
    const result = enginePushRoll({
      rng,
      currentStress: stress.current,
      maxStress: stress.max,
    });

    // Update character stress
    if (!character.stress) {
      character.stress = { current: 0, max: stress.max };
    }
    character.stress.current = result.newStress;

    // Handle trauma if triggered
    let traumaName: string | undefined;
    if (result.traumaTriggered) {
      // Generate a trauma (narrative hook - actual trauma name should come from GM)
      traumaName = "Pushed Too Far";
      if (!character.trauma) {
        character.trauma = [];
      }
      const newTrauma: Trauma = {
        id: `trauma-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        name: traumaName,
        description: `Trauma from pushing too hard: ${traumaName}`,
        acquiredAt: new Date().toISOString(),
      };
      character.trauma.push(newTrauma);
    }

    // Update session RNG state
    session.rng = rng.getState();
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
        reason: "push",
        cost: result.stressCost,
      },
      "push_roll"
    );

    // Emit trauma event if triggered
    if (result.traumaTriggered && traumaName) {
      emitTraumaGained(
        ctx.eventBus,
        input.sessionId,
        {
          characterId: input.characterId,
          characterName: character.name,
          trauma: traumaName,
          totalTraumas: character.trauma?.length ?? 1,
          triggerReason: "push",
        },
        "push_roll"
      );
    }

    return {
      characterId: input.characterId,
      characterName: character.name,
      bonus: result.bonus,
      bonusRoll: result.bonusRoll,
      newTotal: input.originalRoll + result.bonus,
      newMargin: input.originalMargin + result.bonus,
      stress: {
        previous: previousStress,
        current: result.newStress,
        max: stress.max,
        cost: result.stressCost,
      },
      traumaTriggered: result.traumaTriggered,
      trauma: traumaName,
    };
  },
});
