/**
 * Resist Consequence Tool (Shared)
 *
 * Spend stress to reduce or avoid a consequence.
 */

import { z } from "zod";
import { defineSharedTool, type Trauma } from "@rpg-mcp/types";
import {
  createRNG,
  resistConsequence as engineResist,
  ensureStressTracker,
  type ConsequenceSeverity,
} from "@rpg-mcp/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged, emitTraumaGained } from "../events/emitters.js";

/**
 * Input schema for resist_consequence
 */
export const ResistConsequenceInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character resisting the consequence"),
  severity: z
    .enum(["minor", "moderate", "severe"])
    .describe("Severity of consequence to resist (affects stress cost)"),
  resistAbility: z
    .enum(["STR", "AGI", "WIT", "CON"])
    .describe("Ability to roll for potential cost reduction"),
  consequence: z
    .string()
    .optional()
    .describe("Description of the consequence being resisted"),
});

export type ResistConsequenceInput = z.infer<typeof ResistConsequenceInputSchema>;

/**
 * Output type for resist_consequence
 */
export interface ResistConsequenceOutput {
  character: string;
  consequence?: string;
  resistAbility: string;
  abilityMod: number;
  resistRoll: number;
  reduced: boolean;
  stressCost: number;
  stress: {
    current: number;
    max: number;
  };
  traumaTriggered: boolean;
  traumaNote?: string;
  guidance: string;
}

/**
 * Resist consequence tool definition
 */
export const resistConsequenceTool = defineSharedTool({
  name: "resist_consequence",
  description:
    "Spend stress to reduce a consequence. Roll ability to potentially reduce cost. Minor=1, Moderate=2, Severe=3 base cost.",
  inputSchema: ResistConsequenceInputSchema,
  emits: [EventTypes.STRESS_CHANGED, EventTypes.TRAUMA_GAINED],

  handler: async (input, ctx): Promise<ResistConsequenceOutput> => {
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

    // Calculate base cost for reference
    const baseCosts: Record<ConsequenceSeverity, number> = {
      minor: 1,
      moderate: 2,
      severe: 3,
    };

    // Execute resist using engine function
    const result = engineResist({
      character,
      resistAbility: input.resistAbility,
      severity: input.severity,
      rng,
    });

    // Update character stress
    if (!character.stress) {
      character.stress = { current: 0, max: stress.max };
    }
    character.stress.current = result.newStress;

    // Handle trauma if triggered
    let traumaName: string | undefined;
    if (result.traumaTriggered) {
      traumaName = "Breaking Point";
      if (!character.trauma) {
        character.trauma = [];
      }
      const newTrauma: Trauma = {
        id: `trauma-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        name: traumaName,
        description: `Trauma from resisting consequences: ${traumaName}`,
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
        reason: "resist",
        cost: result.stressCost,
      },
      "resist_consequence"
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
          triggerReason: "resist",
        },
        "resist_consequence"
      );
    }

    // Generate human-readable guidance
    let guidance: string;
    if (result.reduced) {
      guidance = `${character.name} resisted the ${input.severity} consequence. The ${input.resistAbility} roll reduced the stress cost from ${baseCosts[input.severity]} to ${result.stressCost}.`;
    } else {
      guidance = `${character.name} took ${result.stressCost} stress to resist the ${input.severity} consequence.`;
    }
    if (result.traumaTriggered) {
      guidance += ` This triggered a trauma!`;
    }

    return {
      character: character.name,
      consequence: input.consequence,
      resistAbility: input.resistAbility,
      abilityMod: result.resistRoll?.abilityMod ?? 0,
      resistRoll: result.resistRoll?.total ?? 0,
      reduced: result.reduced,
      stressCost: result.stressCost,
      stress: {
        current: result.newStress,
        max: stress.max,
      },
      traumaTriggered: result.traumaTriggered,
      traumaNote: traumaName,
      guidance,
    };
  },
});
