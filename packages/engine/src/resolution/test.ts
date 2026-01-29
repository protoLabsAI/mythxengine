/**
 * Skill/ability test resolution
 */

import type {
  Character,
  AbilityName,
  Modifier,
  TestResult,
} from "@rpg-mcp/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";

export interface TestOptions {
  character: Character;
  skill?: string;
  ability?: AbilityName;
  difficulty: number;
  modifiers?: Modifier[];
  rng: RNG;
}

/**
 * Get the ability associated with a skill
 */
function getSkillAbility(character: Character, skillName: string): AbilityName {
  const skill = character.skills.find(
    (s) => s.name.toLowerCase() === skillName.toLowerCase()
  );
  return skill?.ability ?? "WIT";
}

/**
 * Get the bonus from a skill
 */
function getSkillBonus(character: Character, skillName: string): number {
  const skill = character.skills.find(
    (s) => s.name.toLowerCase() === skillName.toLowerCase()
  );
  return skill?.bonus ?? 0;
}

/**
 * Get total condition modifiers for a character
 */
function getConditionMod(character: Character, ability?: AbilityName): number {
  let total = 0;

  for (const condition of character.conditions) {
    for (const effect of condition.effects) {
      if (effect.type === "MODIFY_ABILITY") {
        if (!ability || effect.ability === ability) {
          total += effect.amount;
        }
      }
    }
  }

  return total;
}

/**
 * Resolve a skill or ability test
 *
 * Roll d20 + ability + skill + modifiers vs difficulty
 *
 * Critical success on natural 20 (always succeeds)
 * Critical failure on natural 1 (always fails)
 */
export function resolveTest(options: TestOptions): TestResult {
  const {
    character,
    skill,
    ability,
    difficulty,
    modifiers = [],
    rng,
  } = options;

  // Determine which ability to use
  const abilityName = ability ?? (skill ? getSkillAbility(character, skill) : "WIT");
  const abilityMod = character.abilities[abilityName];

  // Get skill bonus if applicable
  const skillBonus = skill ? getSkillBonus(character, skill) : 0;

  // Sum other modifiers
  const otherMods = modifiers.reduce((sum, m) => sum + m.amount, 0);

  // Condition modifiers
  const conditionMods = getConditionMod(character, abilityName);

  // Total modifier
  const totalMod = abilityMod + skillBonus + otherMods + conditionMods;

  // Roll
  const roll = rollDice("d20", rng);
  const total = roll.natural + totalMod;

  // Determine success
  const natural20 = roll.natural === 20;
  const natural1 = roll.natural === 1;
  const success = natural20 || (!natural1 && total >= difficulty);

  return {
    skill: skill ?? "",
    ability: abilityName,
    abilityMod,
    skillBonus,
    otherMods: otherMods + conditionMods,
    totalMod,
    difficulty,
    roll: {
      ...roll,
      total,
      critical: natural20 ? "success" : natural1 ? "failure" : undefined,
    },
    success,
    margin: total - difficulty,
    critical: natural20 || natural1,
  };
}
