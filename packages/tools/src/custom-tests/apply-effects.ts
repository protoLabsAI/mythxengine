/**
 * Applying a custom test's outcome effects to the roller (#785): stress,
 * minimum stress, ability scores and conditions change on the session the
 * moment the result lands.
 */

import type { Character, Condition, GameTime, OutcomeEffect } from "@mythxengine/types";
import {
  addCondition,
  changeStress,
  changeStressMinimum,
  ensureStressTracker,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";
import { gainStress, resolveStressAmount } from "../stress/penalty.js";

/**
 * What one effect did
 */
export interface AppliedEffect {
  effect: OutcomeEffect;
  /** Whether it changed the character */
  applied: boolean;
  /** What changed, or why nothing did */
  note: string;
}

export interface ApplyOutcomeEffectsOptions {
  /** Game time now, so expired conditions don't block a new one */
  currentTime?: GameTime;
}

/**
 * Apply a custom test's outcome effects to a character. Every dice amount
 * is rolled first, so an amount that can't be rolled throws before
 * anything changes. Mutates the character; the caller saves the session
 * and stores the RNG state. Effects that only make sense on a condition
 * (advantage, resistance, skill modifiers) are reported as not applied
 * rather than dropped.
 */
export function applyOutcomeEffects(
  character: Character,
  effects: OutcomeEffect[],
  rules: RulesContext,
  rng: RNG,
  options: ApplyOutcomeEffectsOptions = {}
): AppliedEffect[] {
  const amounts = effects.map((effect) =>
    effect.type === "MODIFY_STRESS" ? resolveStressAmount(effect.amount, rng).value : 0
  );
  return effects.map((effect, i) => applyOne(character, effect, amounts[i], rules, options));
}

function applyOne(
  character: Character,
  effect: OutcomeEffect,
  stressAmount: number,
  rules: RulesContext,
  options: ApplyOutcomeEffectsOptions
): AppliedEffect {
  const stressConfig = rules.rules.mechanics.stressConfig;
  switch (effect.type) {
    case "MODIFY_ABILITY": {
      const definition = rules.rules.abilityMap.get(effect.ability);
      const score = character.abilities[effect.ability];
      if (!definition || score === undefined) {
        return { effect, applied: false, note: `${character.name} has no ${effect.ability}` };
      }
      const value = Math.min(
        definition.maxValue,
        Math.max(definition.minValue, score + effect.amount)
      );
      character.abilities[effect.ability] = value;
      return { effect, applied: value !== score, note: `${effect.ability} ${score} → ${value}` };
    }
    case "MODIFY_STRESS": {
      if (stressAmount > 0) {
        const gain = gainStress(character, stressAmount, rules);
        let note = `stress ${gain.previous} → ${gain.current}`;
        if (gain.overflow > 0) {
          note +=
            stressConfig.overflow === "reduce_ability"
              ? `; ${gain.overflow} past the max, not applied: take it off the most relevant ability (adjust_stress with \`ability\` applies it)`
              : `; ${gain.overflow} past the max was dropped`;
        }
        return { effect, applied: gain.gained > 0, note };
      }
      const tracker = ensureStressTracker(character, stressConfig);
      character.stress = tracker;
      const change = changeStress(tracker, stressAmount);
      tracker.current = change.current;
      return {
        effect,
        applied: change.current !== change.previous,
        note: `stress ${change.previous} → ${change.current}`,
      };
    }
    case "MODIFY_MIN_STRESS": {
      const tracker = ensureStressTracker(character, stressConfig);
      character.stress = tracker;
      const change = changeStressMinimum(tracker, effect.amount);
      tracker.minimum = change.minimum;
      tracker.current = change.current;
      return {
        effect,
        applied: change.minimum !== change.previousMinimum,
        note: `minimum stress ${change.previousMinimum} → ${change.minimum}`,
      };
    }
    case "ADD_CONDITION": {
      const condition: Condition = {
        id: effect.condition.id,
        name: effect.condition.name,
        description: effect.condition.description,
        duration: effect.condition.duration ?? "permanent",
        effects: effect.condition.effects ?? [],
        stackable: effect.condition.stackable ?? false,
      };
      const result = addCondition({
        conditions: character.conditions,
        condition,
        currentTime: options.currentTime,
      });
      character.conditions = result.conditions;
      return {
        effect,
        applied: result.added,
        note: result.added ? `gained ${condition.name}` : result.message,
      };
    }
    default:
      return {
        effect,
        applied: false,
        note: `${effect.type} only lasts on a condition: wrap it in ADD_CONDITION`,
      };
  }
}
