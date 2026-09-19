/**
 * Custom tests that fire on their own (#785): after a roll with a trigger
 * outcome (a critical failure), every custom test with that trigger runs
 * for the roller and its effects land on the session.
 */

import type { Character, GameTime, IEventBus, SessionState } from "@mythxengine/types";
import {
  findCustomTestsByTrigger,
  resolveCustomTest,
  trackerFormulaValues,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";
import { applyOutcomeEffects, type AppliedEffect } from "./apply-effects.js";
import { emitCustomTestResolved } from "../events/emitters.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";

/**
 * One custom test a trigger ran
 */
export interface TriggeredTest {
  testId: string;
  testName: string;
  roll: { dice: string; natural: number; total: number };
  target: number;
  success: boolean;
  /** A critical roll (by the world's critical rules) */
  critical: boolean;
  /** The outcome's description */
  outcome: string;
  /** The table row, when the outcome has a table */
  tableRoll?: { dice: string; roll: number; result: string };
  /** What each effect did */
  applied: AppliedEffect[];
}

/**
 * Run every custom test with `trigger` for `character`, applying their
 * effects. Rolls on `rng`; mutates the character. The caller saves the
 * session and stores the RNG state.
 */
export function fireTriggeredTests(
  trigger: string,
  character: Character,
  rules: RulesContext,
  rng: RNG,
  currentTime?: GameTime
): TriggeredTest[] {
  return findCustomTestsByTrigger(rules, trigger).map((test) => {
    // Formulas see the character's trackers as they stand right now
    const abilities = {
      ...trackerFormulaValues(character, rules.rules.mechanics.stressConfig),
      ...character.abilities,
    };
    const result = resolveCustomTest({ test, abilities, rng, ctx: rules });
    return {
      testId: test.id,
      testName: test.name,
      roll: { dice: result.roll.dice, natural: result.roll.natural, total: result.roll.total },
      target: result.target,
      success: result.success,
      critical: result.critical,
      outcome: result.outcome.description,
      ...(result.tableRoll
        ? {
            tableRoll: {
              dice: result.tableRoll.dice,
              roll: result.tableRoll.roll,
              result: result.tableRoll.entry.description,
            },
          }
        : {}),
      applied: applyOutcomeEffects(character, result.effects, rules, rng, { currentTime }),
    };
  });
}

/**
 * A short note for a roll summary, e.g. "Panic Check failed: Hysteria"
 */
export function describeTriggeredTests(tests: TriggeredTest[]): string | undefined {
  if (tests.length === 0) return undefined;
  return tests
    .map((t) => {
      const verdict = `${t.testName} ${t.success ? "passed" : "failed"}`;
      return t.tableRoll ? `${verdict}: ${t.tableRoll.result}` : verdict;
    })
    .join("; ");
}

/**
 * Publish what triggered tests did: a CUSTOM_TEST_RESOLVED for each, and a
 * CHARACTER_UPDATED when their effects changed the character
 */
export function emitTriggeredTests(
  eventBus: IEventBus,
  sessionId: string,
  character: Character,
  session: SessionState,
  tests: TriggeredTest[],
  toolId: string,
  causedBy?: string
): void {
  for (const t of tests) {
    emitCustomTestResolved(
      eventBus,
      sessionId,
      {
        characterId: character.id,
        characterName: character.name,
        testId: t.testId,
        testName: t.testName,
        success: t.success,
        critical: t.critical,
        outcome: t.outcome,
        roll: t.roll.total,
        target: t.target,
      },
      toolId,
      causedBy
    );
  }
  const changes = tests.flatMap((t) => t.applied.filter((a) => a.applied).map((a) => a.note));
  if (changes.length > 0) {
    emitCharacterUpdatedFor(
      eventBus,
      sessionId,
      character,
      session,
      { triggeredTests: tests.map((t) => t.testId), effects: changes },
      toolId,
      causedBy
    );
  }
}
