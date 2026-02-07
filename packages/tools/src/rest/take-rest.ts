/**
 * Take Rest Tool
 *
 * Initiates a rest sequence: recovers HP/stress, advances time,
 * clears conditions, and sets the stage to "rest" for the UI.
 */

import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { EventTypes } from "../events/channels.js";
import { emitGMEvent, emitStageChanged } from "../events/emitters.js";

export const TakeRestInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  restType: z
    .enum(["short", "long", "camp"])
    .describe(
      "Type of rest: short (1h, 25% HP, 1 stress), long (8h, 50% HP, 2 stress), camp (12h, full recovery)"
    ),
  location: z.string().optional().describe("Where the party is resting"),
  flavor: z
    .string()
    .optional()
    .describe("Flavor text for the rest scene"),
});

export type TakeRestInput = z.infer<typeof TakeRestInputSchema>;

interface CharacterRestResult {
  characterId: string;
  characterName: string;
  hpRecovered: number;
  hpBefore: number;
  hpAfter: number;
  hpMax: number;
  stressRecovered: number;
  stressBefore: number;
  stressAfter: number;
  conditionsCleared: string[];
}

export interface TakeRestOutput {
  message: string;
  restType: "short" | "long" | "camp";
  durationHours: number;
  results: CharacterRestResult[];
  timeAdvanced: number;
}

const REST_CONFIG = {
  short: { durationHours: 1, hpPercent: 0.25, stressRecover: 1, clearConditions: false },
  long: { durationHours: 8, hpPercent: 0.5, stressRecover: 2, clearConditions: true },
  camp: { durationHours: 12, hpPercent: 1.0, stressRecover: 9, clearConditions: true },
} as const;

export const takeRestTool = defineSharedTool({
  name: "take_rest",
  description:
    "Initiate a rest sequence for the party. Recovers HP and stress, advances game time, and optionally clears conditions. Sets the UI stage to 'rest'.",
  inputSchema: TakeRestInputSchema,
  emits: [EventTypes.PARTY_RESTED],

  handler: async (input, ctx): Promise<TakeRestOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const config = REST_CONFIG[input.restType];
    const results: CharacterRestResult[] = [];

    // Process each character
    for (const character of Object.values(session.characters)) {
      const hpBefore = character.hp.current;
      const hpMax = character.hp.max;
      const hpRecovery = Math.floor(hpMax * config.hpPercent);
      const hpAfter = Math.min(hpMax, hpBefore + hpRecovery);

      // Apply HP recovery
      character.hp.current = hpAfter;

      // Apply stress recovery
      let stressBefore = 0;
      let stressAfter = 0;
      let stressRecovered = 0;
      if (character.stress) {
        stressBefore = character.stress.current;
        stressRecovered = Math.min(stressBefore, config.stressRecover);
        stressAfter = stressBefore - stressRecovered;
        character.stress.current = stressAfter;
      }

      // Clear non-permanent conditions on long/camp rest
      const conditionsCleared: string[] = [];
      if (config.clearConditions && character.conditions) {
        const remaining = character.conditions.filter((c) => {
          // Keep permanent conditions, clear temporary and until_rest
          if (c.duration === "permanent") return true;
          conditionsCleared.push(c.name);
          return false;
        });
        character.conditions = remaining;
      }

      results.push({
        characterId: character.id,
        characterName: character.name,
        hpRecovered: hpAfter - hpBefore,
        hpBefore,
        hpAfter,
        hpMax,
        stressRecovered,
        stressBefore,
        stressAfter,
        conditionsCleared,
      });
    }

    // Advance game time
    const minutesToAdvance = config.durationHours * 60;
    if (session.gameTime) {
      let totalMinutes =
        session.gameTime.day * 24 * 60 +
        session.gameTime.hour * 60 +
        session.gameTime.minute +
        minutesToAdvance;

      session.gameTime.day = Math.floor(totalMinutes / (24 * 60));
      totalMinutes %= 24 * 60;
      session.gameTime.hour = Math.floor(totalMinutes / 60);
      session.gameTime.minute = totalMinutes % 60;
    }

    await ctx.sessions.save(session);

    // Set stage to "rest"
    emitStageChanged(ctx.eventBus, input.sessionId, {
      stage: "rest",
      content: {
        type: "rest",
        data: {
          restType: input.restType,
          location: input.location,
          durationHours: config.durationHours,
          partyStatus: results.map((r) => ({
            characterId: r.characterId,
            characterName: r.characterName,
            hpBefore: { current: r.hpBefore, max: r.hpMax },
            hpAfter: { current: r.hpAfter, max: r.hpMax },
            stressRecovered: r.stressRecovered,
            conditionsCleared: r.conditionsCleared,
          })),
          flavor: input.flavor,
        },
      },
      pushHistory: true,
    }, "take_rest");

    // Emit rest event
    emitGMEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.PARTY_RESTED,
      {
        restType: input.restType,
        durationHours: config.durationHours,
        results,
      },
      "take_rest"
    );

    const totalHp = results.reduce((s, r) => s + r.hpRecovered, 0);
    const totalStress = results.reduce((s, r) => s + r.stressRecovered, 0);

    return {
      message: `${input.restType} rest (${config.durationHours}h): ${totalHp} HP and ${totalStress} stress recovered across ${results.length} characters`,
      restType: input.restType,
      durationHours: config.durationHours,
      results,
      timeAdvanced: minutesToAdvance,
    };
  },
});
