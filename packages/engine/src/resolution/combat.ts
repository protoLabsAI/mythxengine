/**
 * Combat resolution
 */

import type {
  Character,
  Enemy,
  Weapon,
  Modifier,
  AttackResult,
  Effect,
  DamageModification,
  OutcomeType,
  Position,
  EffectLevel,
} from "@mythxengine/types";
import { effectLevelToMultiplier, equippedArmorValue } from "@mythxengine/types";
import type { DiceResult } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollWithAdvantage, calculateNetAdvantage } from "../dice/advantage.js";
import { calculateDamage } from "./damage.js";
import type { RulesContext } from "../rules/context.js";
import {
  getDefaultRulesContext,
  getFitd,
  getAbilityScore,
  checkCriticalSuccess,
  checkCriticalFailure,
  calculateDefenseTarget,
  getResistanceMultiplier,
  getVulnerabilityMultiplier,
} from "../rules/context.js";
import {
  determineOutcomeFromConfig,
  isConditionalCritical,
  isSuccessful,
  unconditionalCriticals,
} from "./outcome.js";
import { rollCheck } from "./test.js";

export interface AttackOptions {
  attacker: Character | Enemy;
  defender: Character | Enemy;
  weapon: Weapon;
  modifiers?: Modifier[];
  rng: RNG;
  /** Explicit sources of advantage (e.g., "flanking", "high ground") */
  advantageSources?: string[];
  /** Explicit sources of disadvantage (e.g., "darkness", "cover") */
  disadvantageSources?: string[];
  /** Damage type for resistance/vulnerability (default: "physical") */
  damageType?: string;
  /** Rules context (uses defaults if not provided) */
  rules?: RulesContext;
  /** Position (risk level) for consequence framing (default: "risky") */
  position?: Position;
  /**
   * Effect level (impact) — multiplies post-armor / post-resistance
   * damage by `effectLevelToMultiplier` (limited 0.5×, standard 1×,
   * great 1.5×). Same multiplier applies to graze damage on partial
   * hits. Default: "standard".
   */
  effectLevel?: EffectLevel;
}

/**
 * Check if combatant is a Character (not an Enemy)
 */
function isCharacter(combatant: Character | Enemy): combatant is Character {
  return "archetypeId" in combatant;
}

/**
 * Get skill bonus for combat
 */
function getCombatSkillBonus(combatant: Character | Enemy, skillName?: string): number {
  if (!skillName) return 0;
  if (!isCharacter(combatant)) return 0; // Enemies don't have skills

  const skill = combatant.skills.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
  return skill?.bonus ?? 0;
}

/**
 * Get condition modifiers for attack
 */
function getAttackConditionMod(combatant: Character | Enemy): number {
  let total = 0;
  for (const condition of combatant.conditions) {
    for (const effect of condition.effects) {
      if (effect.type === "MODIFY_SKILL" && effect.skillId === "combat") {
        total += effect.amount;
      }
    }
  }
  return total;
}

/**
 * Get advantage/disadvantage sources from attacker conditions
 */
function getAttackAdvantage(attacker: Character | Enemy): {
  advantageSources: string[];
  disadvantageSources: string[];
} {
  const advantageSources: string[] = [];
  const disadvantageSources: string[] = [];

  for (const condition of attacker.conditions) {
    for (const effect of condition.effects as Effect[]) {
      if (effect.type === "GRANT_ADVANTAGE") {
        if (effect.scope === "all" || effect.scope === "attacks") {
          advantageSources.push(`condition:${condition.name}`);
        }
      } else if (effect.type === "GRANT_DISADVANTAGE") {
        if (effect.scope === "all" || effect.scope === "attacks") {
          disadvantageSources.push(`condition:${condition.name}`);
        }
      }
    }
  }

  return { advantageSources, disadvantageSources };
}

/**
 * Calculate damage multiplier from defender's resistance/vulnerability
 *
 * @param defender - The defender
 * @param damageType - The damage type being dealt
 * @param rules - Rules context for default multipliers
 * @returns Object with multiplier and reason
 */
function getDamageMultiplier(
  defender: Character | Enemy,
  damageType: string,
  rules: RulesContext
): { multiplier: number; reason?: "resistance" | "vulnerability" } {
  let hasResistance = false;
  let hasVulnerability = false;
  // Use rules context for default multipliers
  let resistanceMultiplier = getResistanceMultiplier(rules);
  let vulnerabilityMultiplier = getVulnerabilityMultiplier(rules);

  for (const condition of defender.conditions) {
    for (const effect of condition.effects as Effect[]) {
      if (
        effect.type === "RESISTANCE" &&
        effect.damageType.toLowerCase() === damageType.toLowerCase()
      ) {
        hasResistance = true;
        if (effect.multiplier !== undefined) {
          resistanceMultiplier = effect.multiplier;
        }
      } else if (
        effect.type === "VULNERABILITY" &&
        effect.damageType.toLowerCase() === damageType.toLowerCase()
      ) {
        hasVulnerability = true;
        if (effect.multiplier !== undefined) {
          vulnerabilityMultiplier = effect.multiplier;
        }
      }
    }
  }

  // If both, they cancel out (like advantage/disadvantage)
  if (hasResistance && hasVulnerability) {
    return { multiplier: 1 };
  }

  if (hasResistance) {
    return { multiplier: resistanceMultiplier, reason: "resistance" };
  }

  if (hasVulnerability) {
    return { multiplier: vulnerabilityMultiplier, reason: "vulnerability" };
  }

  return { multiplier: 1 };
}

/**
 * An anti-armor weapon ignores and destroys armor (worlds with
 * `damage.armorBreaks`). Marked by an "AA" or "anti-armor" property
 * ("[AA]", "anti armour" and the like count too).
 */
function isAntiArmor(weapon: Weapon): boolean {
  return (weapon.properties ?? []).some((p) => /^\[?(aa|anti[- ]?armou?r)\]?$/i.test(p.trim()));
}

/**
 * Get armor value for a defender
 */
function getArmorValue(defender: Character | Enemy): number {
  // For both Character and Enemy, prefer explicit armor field
  if ("armor" in defender && typeof defender.armor === "number") {
    return defender.armor;
  }

  // A character with an itemized inventory is armoured by what it wears:
  // equipping replaces, and broken armor protects nothing until repaired
  // (#824). Only when nothing is equipped do the legacy fields speak.
  const worn = equippedArmorValue((defender as Character).inventory);
  if (worn !== undefined) return worn;

  // For characters, check explicit armorValue in equipment
  const equipment = (defender as Character).equipment;
  if (equipment?.armorValue !== undefined) {
    return equipment.armorValue;
  }

  // Fallback: parse from armor string (legacy support)
  const armorStr = equipment?.armor;
  if (!armorStr) return 0;

  // Try to extract number from description like "Light armor (+1 defense)"
  const match = armorStr.match(/\+(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * What an attack check is measured against in a roll-over world.
 *
 * `"target"` is the defense target as ever. `"none"` means the defender's
 * numbers aren't a target — the check stands against the world's base
 * difficulty alone. In a roll-under world the target comes from the
 * attacker, so this is ignored (and `validateRulesConfig` refuses
 * `defense: "target"` there, where a target number has no meaning).
 */
function attackDifficulty(rules: RulesContext, defender: Character | Enemy): number {
  const { combat, defense } = rules.rules.mechanics;
  return combat.defense === "target"
    ? calculateDefenseTarget(rules, defender.abilities)
    : defense.base;
}

/** The defender's own roll, in a world where defense is opposed. */
export interface DefenseRoll {
  ability: string;
  roll: DiceResult;
  target: number;
  margin: number;
  success: boolean;
}

function rollOpposedDefense(
  defender: Character | Enemy,
  rules: RulesContext,
  rng: RNG
): DefenseRoll {
  const { combat, defense } = rules.rules.mechanics;
  const ability = combat.defenseAbility ?? defense.ability ?? rules.rules.defaultTestAbility;
  const mod = getAbilityScore(rules, defender.abilities, ability, defender.name);
  const check = rollCheck({
    totalMod: mod,
    difficulty: defense.base,
    advantageState: "normal",
    rng,
    rules,
  });
  return {
    ability,
    roll: check.roll,
    target: check.target,
    margin: check.margin,
    success: isSuccessful(check.outcome),
  };
}

/**
 * Resolve an attack
 *
 * Attack roll: d20 + ability + skill vs 10 + defender AGI
 * On hit: roll damage - armor
 *
 * Supports advantage/disadvantage:
 * - Explicit sources passed via advantageSources/disadvantageSources
 * - Conditions with GRANT_ADVANTAGE/GRANT_DISADVANTAGE effects
 * - Advantage + disadvantage cancel to normal roll
 *
 * Supports resistance/vulnerability:
 * - Defender conditions with RESISTANCE/VULNERABILITY effects
 * - Resistance halves damage, vulnerability doubles it
 * - Resistance + vulnerability cancel out
 */
export function resolveAttack(options: AttackOptions): AttackResult {
  const {
    attacker,
    defender,
    weapon,
    modifiers = [],
    rng,
    advantageSources = [],
    disadvantageSources = [],
    damageType = "physical",
    rules = getDefaultRulesContext(),
    position,
    effectLevel,
  } = options;
  // Effect scales damage only in worlds that frame rolls by position and effect
  const { positionEffect } = getFitd(rules);
  const effectMultiplier = positionEffect ? effectLevelToMultiplier(effectLevel) : 1;
  const framing = positionEffect
    ? { position: position ?? "risky", effectLevel: effectLevel ?? "standard" }
    : {};

  // Determine attack ability: the weapon's, or the world's default melee ability
  const attackAbility =
    weapon.ability ?? rules.rules.mechanics.equipmentParsing.defaultMeleeAbility;
  const attackMod = getAbilityScore(rules, attacker.abilities, attackAbility, attacker.name);

  // Get combat skill bonus
  const skillBonus = getCombatSkillBonus(attacker, weapon.skill);

  // Condition modifiers
  const conditionMods = getAttackConditionMod(attacker);

  // Other modifiers
  const otherMods = modifiers.reduce((sum, m) => sum + m.amount, 0);

  // Total attack bonus
  const totalAttackMod = attackMod + skillBonus + conditionMods + otherMods;

  // Defense target from rules context (default: 10 + defender AGI)
  const defenseTarget = calculateDefenseTarget(rules, defender.abilities);

  // Get advantage/disadvantage from attacker conditions
  const conditionAdvantage = getAttackAdvantage(attacker);

  // Combine explicit and condition-based advantage sources
  const allAdvantageSources = [...advantageSources, ...conditionAdvantage.advantageSources];
  const allDisadvantageSources = [
    ...disadvantageSources,
    ...conditionAdvantage.disadvantageSources,
  ];

  // Calculate net advantage state
  const advantageState = calculateNetAdvantage(allAdvantageSources, allDisadvantageSources);

  const { criticals, outcomeThresholds, combat } = rules.rules.mechanics;

  let attackRoll: DiceResult;
  let attackTotal: number;
  let attackMargin: number;
  let criticalHit: boolean;
  let criticalMiss: boolean;
  let outcome: OutcomeType;
  let defenseRoll: DefenseRoll | undefined;
  let checkTarget = 0;

  if (combat.attack === "check") {
    // The attack is an ordinary check of the weapon's ability on the
    // world's test die (#788), so it carries that die's critical rules —
    // doubles and always-ranges included — rather than the d20 subset.
    const check = rollCheck({
      totalMod: totalAttackMod,
      difficulty: attackDifficulty(rules, defender),
      advantageState,
      rng,
      rules,
    });
    attackRoll = check.roll;
    attackTotal = check.total;
    checkTarget = check.target;
    attackMargin = check.margin;
    outcome = check.outcome;
    // A critical is a fact about the roll, never about the size of the
    // margin: `determineOutcomeFromConfig` also returns critical_success
    // for `margin >= outcomeThresholds.criticalSuccess`, and paying double
    // damage for a comfortable hit is not what the d20 path ever did. So
    // the multiplier follows the roll — the world's explicit critical
    // numbers, or a conditional critical such as doubles (#782) on a roll
    // that actually succeeded.
    criticalHit =
      check.isCritSuccess ||
      (isConditionalCritical(check.roll.natural, criticals) && isSuccessful(outcome));
    criticalMiss =
      check.isCritFail ||
      (isConditionalCritical(check.roll.natural, criticals) && !isSuccessful(outcome));

    if (combat.defense === "opposed") {
      // The defender tests too, and the attacker only lands by succeeding
      // with the better result: a defender who also succeeds turns a hit
      // into a miss, and one who fails can't save a failed attack.
      const opposed = rollOpposedDefense(defender, rules, rng);
      defenseRoll = opposed;
      const attackerSucceeded = isSuccessful(outcome);
      const defenderWins = opposed.success && (!attackerSucceeded || opposed.margin > attackMargin);
      if (defenderWins) {
        outcome = criticalMiss ? "critical_failure" : "failure";
        criticalHit = false;
      }
    }
  } else {
    // Roll attack with advantage/disadvantage
    attackRoll = rollWithAdvantage("d20", rng, advantageState);
    attackTotal = attackRoll.natural + totalAttackMod;

    // Calculate attack margin
    attackMargin = attackTotal - defenseTarget;

    // Check for critical using rules context
    criticalHit = checkCriticalSuccess(rules, attackRoll.natural);
    criticalMiss = checkCriticalFailure(rules, attackRoll.natural);

    // A d20 attack doesn't carry the test die's percentile rules (doubles,
    // always-fail bands): those belong to the die it isn't rolling.
    outcome = determineOutcomeFromConfig(
      attackMargin,
      attackRoll.natural,
      outcomeThresholds,
      unconditionalCriticals(criticals)
    );
  }

  // An attack that is a check reports what a check reports: what it was
  // measured against, how far it came in, and the defender's roll when the
  // world opposes it (#788). A d20 attack says none of that.
  const checkReport =
    combat.attack === "check"
      ? {
          target: checkTarget,
          margin: attackMargin,
          ...(defenseRoll ? { defense: defenseRoll } : {}),
        }
      : {};

  // Handle miss (failure or critical failure)
  if (outcome === "failure" || outcome === "critical_failure") {
    return {
      hit: false,
      outcome,
      roll: { ...attackRoll, total: attackTotal },
      critical: criticalMiss ? "miss" : undefined,
      ...checkReport,
      advantageState,
      ...framing,
    };
  }

  // Calculate base damage using rules context for damage config
  const armor = getArmorValue(defender);
  const damageResult = calculateDamage(weapon, attackMod, armor, rng, rules, {
    damageReduction: defender.damageReduction,
    antiArmor: isAntiArmor(weapon),
  });

  // Apply critical damage multiplier from rules context
  const critMultiplier = criticalHit ? criticals.damageMultiplier : 1;
  let baseDamage = Math.floor(damageResult.damage * critMultiplier);

  // Apply resistance/vulnerability using rules context for default multipliers
  const damageMultiplierInfo = getDamageMultiplier(defender, damageType, rules);
  const originalDamage = baseDamage;
  baseDamage = Math.floor(baseDamage * damageMultiplierInfo.multiplier);

  // Build damage modification info if applicable. Uses pre-effect
  // baseline so the resistance/vulnerability story stays clean — the
  // effect multiplier is a separate axis ("how hard did it land")
  // tracked via `effectLevel` on the result.
  let damageModification: DamageModification | undefined;
  if (damageMultiplierInfo.reason) {
    damageModification = {
      originalDamage,
      finalDamage: baseDamage,
      reason: damageMultiplierInfo.reason,
      damageType,
    };
  }

  // Handle partial hit (graze damage from rules.damage.grazeMultiplier).
  // Effect multiplier scales the graze too — a "great" graze still
  // bites, a "limited" graze can round to zero on small numbers.
  if (outcome === "partial") {
    const baseGraze = Math.floor(baseDamage * rules.rules.mechanics.damage.grazeMultiplier);
    // Where armor is a threshold, a graze meets it like any other hit
    // (#824). `baseDamage` is already past the armor, so the graze is
    // taken from the damage *before* it and then measured against the
    // armor: under it the graze does nothing, at or above it the armor
    // breaks and the rest goes through. Without this, a run of grazes
    // chipped a character down through armor that never broke.
    const breaks = rules.rules.mechanics.damage.armorBreaks && armor > 0;
    let grazeDamage: number;
    let grazeBreaksArmor = false;
    if (breaks) {
      const beforeArmor = damageResult.rawDamage - damageResult.damageReduction;
      // Same multipliers as the hit path, in the same order: crit, then
      // resistance/vulnerability, then effect. A world whose criticals are
      // conditional (#782) can mark a partial critical, and that graze
      // must still carry its multiplier.
      const rawGraze = Math.floor(
        Math.floor(beforeArmor * rules.rules.mechanics.damage.grazeMultiplier) *
          critMultiplier *
          damageMultiplierInfo.multiplier *
          effectMultiplier
      );
      if (isAntiArmor(weapon)) {
        // Anti-armor ignores the armor and destroys it, on a graze as on a
        // hit: the weapon is defined by getting through (#824)
        grazeBreaksArmor = true;
        grazeDamage = Math.max(rules.rules.mechanics.damage.minimumDamage, rawGraze);
      } else {
        grazeBreaksArmor = rawGraze >= armor;
        grazeDamage = grazeBreaksArmor
          ? Math.max(rules.rules.mechanics.damage.minimumDamage, rawGraze - armor)
          : 0;
      }
    } else {
      grazeDamage = Math.floor(baseGraze * effectMultiplier);
    }
    const defenderHpRemaining = defender.hp.current - grazeDamage;

    return {
      hit: false, // Backwards compat: partial is not a "hit"
      outcome,
      roll: { ...attackRoll, total: attackTotal },
      grazeDamage,
      ...(grazeBreaksArmor ? { armorDestroyed: true } : {}),
      ...checkReport,
      defenderHpRemaining,
      advantageState,
      damageModification,
      ...framing,
    };
  }

  // Full hit (success or critical success). Effect multiplier applies
  // last so it scales the final delivered impact, including crit
  // multiplier and any resistance/vulnerability adjustment.
  const finalDamage = Math.floor(baseDamage * effectMultiplier);
  const defenderHpRemaining = defender.hp.current - finalDamage;

  return {
    hit: true,
    outcome,
    roll: { ...attackRoll, total: attackTotal },
    damage: finalDamage,
    critical: criticalHit ? "hit" : undefined,
    ...checkReport,
    ...(damageResult.armorDestroyed ? { armorDestroyed: true } : {}),
    defenderHpRemaining,
    advantageState,
    damageModification,
    ...framing,
  };
}
