/**
 * Roll Custom Test Tool (Shared)
 *
 * Perform custom tests defined in world pack rules (e.g., panic checks).
 */

import { z } from "zod";
import { defineSharedTool, type OutcomeEffect } from "@mythxengine/types";
import {
  createRNG,
  resolveCustomTest,
  findCustomTest,
  trackerFormulaValues,
  type RulesContext,
} from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitCustomTestResolved } from "../events/emitters.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";
import { applyOutcomeEffects, type AppliedEffect } from "../custom-tests/apply-effects.js";

/**
 * Input schema for roll_custom_test
 */
export const RollCustomTestInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character performing the test"),
  testId: z.string().describe("Custom test ID (e.g., 'panic', 'sanity_check')"),
  modifiers: z.number().optional().describe("Additional modifiers"),
});

export type RollCustomTestInput = z.infer<typeof RollCustomTestInputSchema>;

/**
 * Output type for roll_custom_test
 */
export interface RollCustomTestOutput {
  testId: string;
  testName: string;
  character: string;
  roll: {
    dice: string;
    natural: number;
    modifier: number;
    total: number;
  };
  target: number;
  success: boolean;
  critical: boolean;
  outcome: string;
  tableRoll?: {
    dice: string;
    roll: number;
    result: string;
  };
  effects?: OutcomeEffect[];
  /** What each effect did to the character (they're applied, not just listed) */
  applied?: AppliedEffect[];
}

/**
 * Roll custom test tool definition
 */
export const rollCustomTestTool = defineSharedTool({
  name: "roll_custom_test",
  description:
    "Perform a custom test defined in the world pack rules (e.g., panic check, sanity roll). Returns success/failure and any table roll, and applies the outcome's effects (stress, minimum stress, ability changes, conditions) to the character, reporting what each did. Tests with a critical_failure trigger also run on their own after a critical failure.",
  inputSchema: RollCustomTestInputSchema,
  emits: [EventTypes.CUSTOM_TEST_RESOLVED, EventTypes.CHARACTER_UPDATED],

  handler: async (input, ctx): Promise<RollCustomTestOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // Load rules context for the session
    const rules = (await ctx.getRules(session)) as RulesContext;

    // Find the custom test definition
    const testDef = findCustomTest(rules, input.testId);
    if (!testDef) {
      const availableTests = rules.rules.customTests?.map((t) => t.id).join(", ") || "(none)";
      throw new Error(`Custom test not found: ${input.testId}. Available tests: ${availableTests}`);
    }

    const rng = createRNG(session.rng);

    // Formulas and ability lookups read the character's abilities, plus its
    // trackers ({STRESS}, {STRESS_MIN}, {HEALTH}, {HEALTH_MAX}, {WOUNDS},
    // {WOUNDS_MAX}; an ability with the same id wins)
    const { stressConfig, health } = rules.rules.mechanics;
    const abilities: Record<string, number> = {
      ...trackerFormulaValues(character, stressConfig, health),
      ...character.abilities,
    };

    // Resolve the custom test
    const result = resolveCustomTest({
      test: testDef,
      abilities,
      rng,
      ctx: rules,
      modifiers: input.modifiers,
    });

    // The outcome's effects land on the character, in the same write
    const applied = applyOutcomeEffects(character, result.effects, rules, rng, {
      currentTime: session.gameTime,
    });

    // Update session RNG
    session.rng = rng.getState();
    await ctx.sessions.save(session);

    // Build response
    const response: RollCustomTestOutput = {
      testId: result.testId,
      testName: testDef.name,
      character: character.name,
      roll: result.roll,
      target: result.target,
      success: result.success,
      critical: result.critical,
      outcome: result.outcome.description,
    };

    // Include table roll if applicable
    if (result.tableRoll) {
      response.tableRoll = {
        dice: result.tableRoll.dice,
        roll: result.tableRoll.roll,
        result: result.tableRoll.entry.description,
      };
    }

    // Include the effects and what they did
    if (result.effects.length > 0) {
      response.effects = result.effects;
      response.applied = applied;
    }

    // Emit event for real-time sync — `ctx.currentTurnId` groups
    // this row under the parent chat turn in gameplay_events. Use
    // `character.id` (canonical UUID) — same fix as roll_test, keeps
    // the published event consistent for consumers expecting a stable
    // ID even though this tool's lookup is UUID-only today.
    emitCustomTestResolved(
      ctx.eventBus,
      input.sessionId,
      {
        characterId: character.id,
        characterName: character.name,
        testId: result.testId,
        testName: testDef.name,
        success: result.success,
        critical: result.critical,
        outcome: result.outcome.description,
        roll: result.roll.total,
        target: result.target,
      },
      "roll_custom_test",
      ctx.currentTurnId
    );
    if (applied.some((a) => a.applied)) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        character,
        session,
        { customTest: result.testId, effects: applied.filter((a) => a.applied).map((a) => a.note) },
        "roll_custom_test",
        ctx.currentTurnId
      );
    }

    return response;
  },
});
