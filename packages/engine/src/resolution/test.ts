/**
 * Skill/ability test resolution
 */

import type {
  Character,
  AbilityName,
  RollAdvantageState,
  CriticalsConfig,
  DiceResult,
  Modifier,
  OutcomeType,
  TestResult,
  Effect,
  Position,
  EffectLevel,
} from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollWithAdvantage, calculateNetAdvantage } from "../dice/advantage.js";
import type { RulesContext } from "../rules/context.js";
import {
  getDefaultRulesContext,
  getFitd,
  getAbilityScore,
  requireKnownAbility,
  checkCriticalSuccess,
  checkCriticalFailure,
  getTestDice,
  isRollUnder,
  usesZeroBasedTestDice,
} from "../rules/context.js";
import { determineOutcomeFromConfig, isConditionalCritical, isSuccessful } from "./outcome.js";

export interface TestOptions {
  character: Character;
  skill?: string;
  ability?: AbilityName;
  /** Target number for roll-over tests. Not used in roll-under, where the target is ability + skill + modifiers. */
  difficulty: number;
  modifiers?: Modifier[];
  rng: RNG;
  /** Explicit sources of advantage (e.g., "flanking", "high ground") */
  advantageSources?: string[];
  /** Explicit sources of disadvantage (e.g., "darkness", "wounded") */
  disadvantageSources?: string[];
  /** Rules context (uses defaults if not provided) */
  rules?: RulesContext;
  /** Position (risk level) for consequence framing (default: "risky") */
  position?: Position;
  /** Effect level (impact) for success interpretation (default: "standard") */
  effectLevel?: EffectLevel;
}

/**
 * Get the ability associated with a skill, or the world's default test
 * ability for a skill the character doesn't have
 */
function getSkillAbility(
  character: Character,
  skillName: string,
  rules: RulesContext
): AbilityName {
  const skill = character.skills.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
  return skill?.ability ?? rules.rules.defaultTestAbility;
}

/**
 * Get the bonus from a skill
 */
function getSkillBonus(character: Character, skillName: string): number {
  const skill = character.skills.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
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
 * Get advantage/disadvantage sources from character conditions
 *
 * @param character - The character to check
 * @param scope - The scope to check ("skill_tests" or "all")
 * @param skillName - Optional specific skill being tested
 */
function getConditionAdvantage(
  character: Character,
  scope: "skill_tests" | "all",
  skillName?: string
): { advantageSources: string[]; disadvantageSources: string[] } {
  const advantageSources: string[] = [];
  const disadvantageSources: string[] = [];

  for (const condition of character.conditions) {
    for (const effect of condition.effects as Effect[]) {
      if (effect.type === "GRANT_ADVANTAGE") {
        // Check if scope matches
        if (effect.scope === "all" || effect.scope === scope) {
          // Check if skill matches (if skills are specified)
          if (
            !effect.skills ||
            effect.skills.length === 0 ||
            (skillName && effect.skills.some((s) => s.toLowerCase() === skillName.toLowerCase()))
          ) {
            advantageSources.push(`condition:${condition.name}`);
          }
        }
      } else if (effect.type === "GRANT_DISADVANTAGE") {
        if (effect.scope === "all" || effect.scope === scope) {
          if (
            !effect.skills ||
            effect.skills.length === 0 ||
            (skillName && effect.skills.some((s) => s.toLowerCase() === skillName.toLowerCase()))
          ) {
            disadvantageSources.push(`condition:${condition.name}`);
          }
        }
      }
    }
  }

  return { advantageSources, disadvantageSources };
}

/**
 * Shift a roll to 0-based faces (d100 = 00–99, d10 = 0–9). The RNG draw is
 * unchanged, so replays stay identical; only the face values move down one.
 */
function toZeroBased(roll: DiceResult): DiceResult {
  const natural = roll.natural - roll.rolls.length;
  return {
    ...roll,
    rolls: roll.rolls.map((face) => face - 1),
    natural,
    total: natural + roll.modifier,
    advantage: roll.advantage && {
      ...roll.advantage,
      bothRolls: [roll.advantage.bothRolls[0] - 1, roll.advantage.bothRolls[1] - 1],
    },
  };
}

/**
 * Resolve a skill or ability test
 *
 * Roll-over (default): d20 + ability + skill + modifiers vs difficulty.
 * Roll-under (`mechanics.rollUnder`): the target is ability + skill +
 * modifiers and the raw die has to come in under it; `difficulty` is not
 * used, and the result's `difficulty` field reports the target instead.
 *
 * Critical success/failure based on rules context (default: nat 20/1)
 *
 * Supports advantage/disadvantage:
 * - Explicit sources passed via advantageSources/disadvantageSources
 * - Conditions with GRANT_ADVANTAGE/GRANT_DISADVANTAGE effects
 * - Advantage + disadvantage cancel to normal roll
 */
/**
 * One check, rolled the world's way.
 *
 * Both a skill test and — in a world where attacks are checks (#788) — an
 * attack come through here, so there is one definition of how a check is
 * rolled: which die, which direction advantage keeps, what the target is,
 * and how the margin becomes an outcome.
 */
export interface CheckOptions {
  /** Ability + skill + conditions + situational modifiers. */
  totalMod: number;
  /** The number to beat in roll-over. Ignored in roll-under. */
  difficulty: number;
  advantageState: RollAdvantageState;
  rng: RNG;
  rules: RulesContext;
  /** Criticals to apply, when they differ from the world's (attacks, #782). */
  criticals?: CriticalsConfig;
}

export interface CheckOutcome {
  roll: DiceResult;
  /** What the roll is measured against: the target in roll-under, the difficulty in roll-over. */
  target: number;
  total: number;
  margin: number;
  outcome: OutcomeType;
  isCritSuccess: boolean;
  isCritFail: boolean;
  rollUnder: boolean;
}

export function rollCheck(options: CheckOptions): CheckOutcome {
  const { totalMod, difficulty, advantageState, rng, rules } = options;

  // Roll-over: the modifiers add to the die and the total has to reach the
  // difficulty. Roll-under: the modifiers ARE the target (ability score +
  // skill + situational), and the raw die has to come in under it. Adding
  // them to the die instead would make a better character less likely to
  // succeed.
  const rollUnder = isRollUnder(rules);

  // Roll with advantage/disadvantage (dice type from rules). Advantage keeps
  // the better die: the higher one in roll-over, the lower one in roll-under.
  const dice = getTestDice(rules);
  const rolled = rollWithAdvantage(
    dice,
    rng,
    advantageState,
    undefined,
    rollUnder ? "lower" : "higher"
  );
  const roll = usesZeroBasedTestDice(rules) ? toZeroBased(rolled) : rolled;

  const target = rollUnder ? totalMod : difficulty;
  const total = rollUnder ? roll.natural : roll.natural + totalMod;

  // Check for criticals using rules context
  const isCritSuccess = checkCriticalSuccess(rules, roll.natural);
  const isCritFail = checkCriticalFailure(rules, roll.natural);

  // Margin ≥ 0 is a success in both modes, so determineOutcomeFromConfig
  // works unchanged. In roll-under that means die ≤ target; a world that
  // needs die < target sets outcomeThresholds.success and .partial to 1.
  const margin = rollUnder ? target - total : total - target;

  const { outcomeThresholds } = rules.rules.mechanics;
  const criticals = options.criticals ?? rules.rules.mechanics.criticals;
  const outcome = determineOutcomeFromConfig(margin, roll.natural, outcomeThresholds, criticals);

  return { roll, target, total, margin, outcome, isCritSuccess, isCritFail, rollUnder };
}

export function resolveTest(options: TestOptions): TestResult {
  const {
    character,
    skill,
    ability,
    difficulty,
    modifiers = [],
    rng,
    advantageSources = [],
    disadvantageSources = [],
    rules = getDefaultRulesContext(),
    position,
    effectLevel,
  } = options;

  // Determine which ability to use: the one named, the skill's, or the
  // world's default test ability
  const abilityName = requireKnownAbility(
    rules,
    ability ?? (skill ? getSkillAbility(character, skill, rules) : rules.rules.defaultTestAbility)
  );
  const abilityMod = getAbilityScore(rules, character.abilities, abilityName, character.name);

  // Get skill bonus if applicable
  const skillBonus = skill ? getSkillBonus(character, skill) : 0;

  // Sum other modifiers
  const otherMods = modifiers.reduce((sum, m) => sum + m.amount, 0);

  // Condition modifiers
  const conditionMods = getConditionMod(character, abilityName);

  // Total modifier
  const totalMod = abilityMod + skillBonus + otherMods + conditionMods;

  // Get advantage/disadvantage from conditions
  const conditionAdvantage = getConditionAdvantage(character, "skill_tests", skill);

  // Combine explicit and condition-based advantage sources
  const allAdvantageSources = [...advantageSources, ...conditionAdvantage.advantageSources];
  const allDisadvantageSources = [
    ...disadvantageSources,
    ...conditionAdvantage.disadvantageSources,
  ];

  // Calculate net advantage state
  const advantageState = calculateNetAdvantage(allAdvantageSources, allDisadvantageSources);

  const { roll, target, total, margin, outcome, isCritSuccess, isCritFail } = rollCheck({
    totalMod,
    difficulty,
    advantageState,
    rng,
    rules,
  });

  // Derive success boolean for backwards compatibility
  const success = isSuccessful(outcome);

  return {
    skill: skill ?? "",
    ability: abilityName,
    abilityMod,
    skillBonus,
    otherMods: otherMods + conditionMods,
    totalMod,
    difficulty: target,
    roll: {
      ...roll,
      total,
    },
    success,
    margin,
    // Unconditional, or a conditional critical (doubles) of either kind
    critical:
      isCritSuccess ||
      isCritFail ||
      isConditionalCritical(roll.natural, rules.rules.mechanics.criticals),
    advantageState,
    // Five-tier outcome fields; position and effect only in worlds that use them
    outcome,
    ...(getFitd(rules).positionEffect
      ? { position: position ?? "risky", effectLevel: effectLevel ?? "standard" }
      : {}),
  };
}
