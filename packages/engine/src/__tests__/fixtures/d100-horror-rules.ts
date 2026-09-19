/**
 * Rules for the d100 roll-under horror test world (#790): four stats and
 * three saves on a 0–100 scale, replacing the default STR/AGI/WIT/CON.
 *
 * Generic on purpose: no published game's name, tables or text. Later
 * slices extend this same fixture (roll-under, criticals, stress, panic,
 * wounds, armor) so every Mothership-style mechanic is tested against one
 * world.
 */

import type { AbilityDefinition, WorldRulesConfig } from "@mythxengine/types";

const score = (
  id: string,
  name: string,
  category: "stat" | "save",
  usage?: AbilityDefinition["usage"]
): AbilityDefinition => ({
  id,
  name,
  description: `${name} (0–100)`,
  minValue: 0,
  maxValue: 100,
  defaultValue: 30,
  category,
  usage,
});

export const D100_HORROR_ABILITIES: AbilityDefinition[] = [
  score("STR", "Strength", "stat", { meleeAttack: true }),
  score("SPD", "Speed", "stat", { initiative: true }),
  score("INT", "Intellect", "stat", { defaultTest: true }),
  score("CMB", "Combat", "stat", { rangedAttack: true }),
  score("SAN", "Sanity", "save"),
  score("FEAR", "Fear", "save"),
  score("BODY", "Body", "save"),
];

export const D100_HORROR_RULES: WorldRulesConfig = {
  abilities: { replace: D100_HORROR_ABILITIES },
};

/** A character sheet with every d100-horror score set. */
export function d100HorrorScores(overrides: Record<string, number> = {}): Record<string, number> {
  return {
    STR: 35,
    SPD: 40,
    INT: 45,
    CMB: 30,
    SAN: 25,
    FEAR: 30,
    BODY: 28,
    ...overrides,
  };
}
