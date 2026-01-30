/**
 * Roll Test Tool (Shared)
 *
 * Perform skill/ability tests against difficulty.
 */

import { z } from "zod";
import { defineSharedTool, DIFFICULTY, type Modifier } from "@rpg-mcp/types";
import { createRNG, resolveTest, type RulesContext } from "@rpg-mcp/engine";
import { EventTypes } from "../events/channels.js";
import { emitTestResolved } from "../events/emitters.js";

/**
 * Input schema for roll_test
 */
export const RollTestInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character performing the test"),
  skill: z.string().optional().describe("Skill to use (optional)"),
  ability: z
    .enum(["STR", "AGI", "WIT", "CON"])
    .optional()
    .describe("Ability to use (optional, defaults to skill's ability or WIT)"),
  difficulty: z
    .union([z.number(), z.enum(["EASY", "STANDARD", "HARD", "EXTREME"])])
    .describe(
      "Difficulty (number or level: EASY=8, STANDARD=12, HARD=16, EXTREME=20)"
    ),
  modifiers: z
    .array(
      z.object({
        source: z.string(),
        amount: z.number(),
      })
    )
    .optional()
    .describe("Additional modifiers"),
  advantageSources: z
    .array(z.string())
    .optional()
    .describe("Sources granting advantage (e.g., 'flanking', 'high ground')"),
  disadvantageSources: z
    .array(z.string())
    .optional()
    .describe("Sources granting disadvantage (e.g., 'darkness', 'wounded')"),
});

export type RollTestInput = z.infer<typeof RollTestInputSchema>;

/**
 * Output type for roll_test
 */
export interface RollTestOutput {
  character: string;
  skill: string | null;
  ability: string;
  difficulty: number;
  advantageState: "advantage" | "disadvantage" | "normal";
  roll: {
    natural: number;
    total: number;
    critical?: "success" | "failure";
    advantage?: {
      bothRolls: [number, number];
      selected: "higher" | "lower";
    };
  };
  modifiers: {
    ability: number;
    skill: number;
    other: number;
    total: number;
  };
  success: boolean;
  margin: number;
  critical: boolean;
}

/**
 * Roll test tool definition
 */
export const rollTestTool = defineSharedTool({
  name: "roll_test",
  description:
    "Perform a skill or ability test for a character. Rolls d20 + ability + skill + modifiers vs difficulty. Supports advantage/disadvantage.",
  inputSchema: RollTestInputSchema,
  emits: [EventTypes.TEST_RESOLVED],

  handler: async (input, ctx): Promise<RollTestOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // Resolve difficulty
    let difficulty: number;
    if (typeof input.difficulty === "string") {
      difficulty = DIFFICULTY[input.difficulty];
    } else {
      difficulty = input.difficulty;
    }

    // Load rules context for the session
    const rules = (await ctx.getRules(session)) as RulesContext;

    const rng = createRNG(session.rng);

    const result = resolveTest({
      character,
      skill: input.skill,
      ability: input.ability,
      difficulty,
      modifiers: input.modifiers as Modifier[],
      rng,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
      rules,
    });

    // Update session RNG
    session.rng = rng.getState();
    await ctx.sessions.save(session);

    // Build roll info with advantage details
    const rollInfo: RollTestOutput["roll"] = {
      natural: result.roll.natural,
      total: result.roll.total,
      critical: result.roll.critical,
    };
    if (result.roll.advantage) {
      rollInfo.advantage = {
        bothRolls: result.roll.advantage.bothRolls,
        selected: result.roll.advantage.selected,
      };
    }

    // Emit event for real-time sync
    emitTestResolved(ctx.eventBus, input.sessionId, {
      characterId: input.characterId,
      characterName: character.name,
      skill: result.skill || undefined,
      ability: result.ability,
      success: result.success,
      margin: result.margin,
      roll: result.roll.natural,
      critical: result.roll.critical,
    });

    return {
      character: character.name,
      skill: result.skill || null,
      ability: result.ability,
      difficulty: result.difficulty,
      advantageState: result.advantageState,
      roll: rollInfo,
      modifiers: {
        ability: result.abilityMod,
        skill: result.skillBonus,
        other: result.otherMods,
        total: result.totalMod,
      },
      success: result.success,
      margin: result.margin,
      critical: result.critical,
    };
  },
});
