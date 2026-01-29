/**
 * Initiative resolution
 */

import type { Character, Enemy, InitiativeResult } from "@rpg-mcp/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";

type Combatant = Character | Enemy;

/**
 * Roll initiative for all combatants
 *
 * Initiative = d20 + AGI
 * Returns array of IDs in order (highest first)
 */
export function rollInitiative(
  combatants: readonly Combatant[],
  rng: RNG
): string[] {
  const results: InitiativeResult[] = [];

  for (const combatant of combatants) {
    const roll = rollDice("d20", rng);
    const agiMod = combatant.abilities.AGI;
    const total = roll.total + agiMod;

    results.push({
      characterId: combatant.id,
      roll,
      total,
    });
  }

  // Sort by total (descending), then by AGI (descending) for ties
  results.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;

    // Find combatants for tie-breaking by AGI
    const combatantA = combatants.find((c) => c.id === a.characterId);
    const combatantB = combatants.find((c) => c.id === b.characterId);
    const agiA = combatantA?.abilities.AGI ?? 0;
    const agiB = combatantB?.abilities.AGI ?? 0;

    return agiB - agiA;
  });

  return results.map((r) => r.characterId);
}

/**
 * Get initiative results with full details
 */
export function rollInitiativeDetailed(
  combatants: readonly Combatant[],
  rng: RNG
): InitiativeResult[] {
  const results: InitiativeResult[] = [];

  for (const combatant of combatants) {
    const roll = rollDice("d20", rng);
    const agiMod = combatant.abilities.AGI;
    const total = roll.total + agiMod;

    results.push({
      characterId: combatant.id,
      roll,
      total,
    });
  }

  // Sort by total (descending)
  results.sort((a, b) => b.total - a.total);

  return results;
}
