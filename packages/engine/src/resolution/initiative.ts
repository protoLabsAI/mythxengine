/**
 * Initiative resolution
 */

import type { Character, Enemy, InitiativeResult } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";
import type { RulesContext } from "../rules/context.js";
import { getDefaultRulesContext, getInitiativeAbility } from "../rules/context.js";
import { rollCheck } from "./test.js";
import { isSuccessful } from "./outcome.js";

type Combatant = Character | Enemy;

/** An enemy carries its attacks inline; a player character doesn't. */
function isEnemy(combatant: Combatant): boolean {
  return "attacks" in combatant;
}

/**
 * Initiative as a check (#788): each character tests the initiative
 * ability, and the ones who pass act before the enemies while the ones
 * who fail act after. The enemies keep their own order between them, so
 * turn order is a consequence of the checks rather than a separate roll.
 */
function initiativeByCheck(
  combatants: readonly Combatant[],
  rng: RNG,
  rules: RulesContext
): InitiativeResult[] {
  const { combat, defense } = rules.rules.mechanics;
  const ability = combat.initiativeAbility ?? getInitiativeAbility(rules) ?? defense.ability;

  const before: InitiativeResult[] = [];
  const enemies: InitiativeResult[] = [];
  const after: InitiativeResult[] = [];

  for (const combatant of combatants) {
    if (isEnemy(combatant)) {
      // No roll: the enemies' order among themselves is the one they came in
      enemies.push({ characterId: combatant.id, roll: NO_ROLL, total: 0 });
      continue;
    }
    const mod = ability ? (combatant.abilities[ability] ?? 0) : 0;
    const check = rollCheck({
      totalMod: mod,
      difficulty: defense.base,
      advantageState: "normal",
      rng,
      rules,
    });
    const result: InitiativeResult = {
      characterId: combatant.id,
      roll: check.roll,
      total: check.total,
    };
    (isSuccessful(check.outcome) ? before : after).push(result);
  }

  return [...before, ...enemies, ...after];
}

/** Stands in for a die an enemy never rolls in check initiative. */
const NO_ROLL: InitiativeResult["roll"] = {
  expression: "",
  rolls: [],
  modifier: 0,
  total: 0,
  natural: 0,
};

/**
 * Roll initiative for all combatants.
 *
 * Initiative formula: `d20 + abilities[initiativeAbility]`, where the
 * initiative ability is resolved from the world's rules (the first
 * ability flagged `usage.initiative: true`: AGI for the default set). A
 * world without one rolls initiative on the die alone.
 *
 * Ties are broken by the same ability mod, descending.
 *
 * Returns the combatant ids in turn order (highest first).
 */
export function rollInitiative(
  combatants: readonly Combatant[],
  rng: RNG,
  rules: RulesContext = getDefaultRulesContext()
): string[] {
  if (rules.rules.mechanics.combat.initiative === "check") {
    return initiativeByCheck(combatants, rng, rules).map((r) => r.characterId);
  }
  const ability = getInitiativeAbility(rules);
  const results: InitiativeResult[] = [];

  for (const combatant of combatants) {
    const roll = rollDice("d20", rng);
    const mod = ability ? (combatant.abilities[ability] ?? 0) : 0;
    const total = roll.total + mod;

    results.push({
      characterId: combatant.id,
      roll,
      total,
    });
  }

  results.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const combatantA = combatants.find((c) => c.id === a.characterId);
    const combatantB = combatants.find((c) => c.id === b.characterId);
    const modA = ability ? (combatantA?.abilities[ability] ?? 0) : 0;
    const modB = ability ? (combatantB?.abilities[ability] ?? 0) : 0;
    return modB - modA;
  });

  return results.map((r) => r.characterId);
}

/**
 * Get initiative results with full details.
 */
export function rollInitiativeDetailed(
  combatants: readonly Combatant[],
  rng: RNG,
  rules: RulesContext = getDefaultRulesContext()
): InitiativeResult[] {
  if (rules.rules.mechanics.combat.initiative === "check") {
    return initiativeByCheck(combatants, rng, rules);
  }
  const ability = getInitiativeAbility(rules);
  const results: InitiativeResult[] = [];

  for (const combatant of combatants) {
    const roll = rollDice("d20", rng);
    const mod = ability ? (combatant.abilities[ability] ?? 0) : 0;
    const total = roll.total + mod;

    results.push({
      characterId: combatant.id,
      roll,
      total,
    });
  }

  results.sort((a, b) => b.total - a.total);

  return results;
}
