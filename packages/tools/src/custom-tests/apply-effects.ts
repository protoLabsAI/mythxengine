/**
 * Applying a custom test's outcome effects to the roller (#785): stress,
 * minimum stress, ability scores and conditions change on the session the
 * moment the result lands.
 */

import type { Character, Condition, OutcomeEffect } from "@mythxengine/types";
import {
  changeStress,
  changeStressMinimum,
  ensureStressTracker,
  rollDice,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";
import { gainStress } from "../stress/penalty.js";

/**
 * What one effect did
 */
export interface AppliedEffect {
  effect: OutcomeEffect;
  applied: boolean;
  /** What changed, or why nothing did */
  note: string;
}

/**
 * Apply a custom test's outcome effects to a character. Mutates the
 * character; the caller saves the session and stores the RNG state.
 * Effects that only make sense on a condition (advantage, resistance,
 * skill modifiers) are reported as not applied rather than dropped.
 */
export function applyOutcomeEffects(
  character: Character,
  effects: OutcomeEffect[],
  rules: RulesContext,
  rng: RNG
): AppliedEffect[] {
  return effects.map((effect) => applyOne(character, effect, rules, rng));
}

function applyOne(
  character: Character,
  effect: OutcomeEffect,
  rules: RulesContext,
  rng: RNG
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
      return { effect, applied: true, note: `${effect.ability} ${score} → ${value}` };
    }
    case "MODIFY_STRESS": {
      const amount =
        typeof effect.amount === "number" ? effect.amount : rollSigned(effect.amount, rng);
      if (amount > 0) {
        const gain = gainStress(character, amount, rules);
        return {
          effect,
          applied: true,
          note: `stress ${gain.previous} → ${gain.current}${gain.overflow ? ` (${gain.overflow} past the max)` : ""}`,
        };
      }
      const tracker = ensureStressTracker(character, stressConfig);
      character.stress = tracker;
      const change = changeStress(tracker, amount);
      tracker.current = change.current;
      return { effect, applied: true, note: `stress ${change.previous} → ${change.current}` };
    }
    case "MODIFY_MIN_STRESS": {
      const tracker = ensureStressTracker(character, stressConfig);
      character.stress = tracker;
      const change = changeStressMinimum(tracker, effect.amount);
      tracker.minimum = change.minimum;
      tracker.current = change.current;
      return {
        effect,
        applied: true,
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
      const has = character.conditions.some((c) => c.id === condition.id);
      if (has && !condition.stackable) {
        return { effect, applied: false, note: `${character.name} already has ${condition.name}` };
      }
      character.conditions.push(condition);
      return { effect, applied: true, note: `gained ${condition.name}` };
    }
    default:
      return {
        effect,
        applied: false,
        note: `${effect.type} only lasts on a condition: wrap it in ADD_CONDITION`,
      };
  }
}

/** Roll "1d10" or "-1d6" as a signed number */
function rollSigned(expression: string, rng: RNG): number {
  const text = expression.trim();
  const sign = text.startsWith("-") ? -1 : 1;
  return sign * rollDice(text.replace(/^[+-]\s*/, ""), rng).total;
}
