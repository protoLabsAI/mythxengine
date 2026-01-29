/**
 * Combat resolution
 */

import type {
  Character,
  Enemy,
  Weapon,
  Modifier,
  AttackResult,
} from "@rpg-mcp/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";
import { calculateDamage } from "./damage.js";

export interface AttackOptions {
  attacker: Character | Enemy;
  defender: Character | Enemy;
  weapon: Weapon;
  modifiers?: Modifier[];
  rng: RNG;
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
function getCombatSkillBonus(
  combatant: Character | Enemy,
  skillName?: string
): number {
  if (!skillName) return 0;
  if (!isCharacter(combatant)) return 0; // Enemies don't have skills

  const skill = combatant.skills.find(
    (s) => s.name.toLowerCase() === skillName.toLowerCase()
  );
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
 * Get armor value for a defender
 */
function getArmorValue(defender: Character | Enemy): number {
  if ("armor" in defender && typeof defender.armor === "number") {
    return defender.armor;
  }
  // Parse armor from equipment description if character
  const armorStr = (defender as Character).equipment?.armor;
  if (!armorStr) return 0;

  // Try to extract number from description like "Light armor (+1 defense)"
  const match = armorStr.match(/\+(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Resolve an attack
 *
 * Attack roll: d20 + ability + skill vs 10 + defender AGI
 * On hit: roll damage - armor
 */
export function resolveAttack(options: AttackOptions): AttackResult {
  const { attacker, defender, weapon, modifiers = [], rng } = options;

  // Determine attack ability
  const attackAbility = weapon.ability ?? "STR";
  const attackMod = attacker.abilities[attackAbility];

  // Get combat skill bonus
  const skillBonus = getCombatSkillBonus(attacker, weapon.skill);

  // Condition modifiers
  const conditionMods = getAttackConditionMod(attacker);

  // Other modifiers
  const otherMods = modifiers.reduce((sum, m) => sum + m.amount, 0);

  // Total attack bonus
  const totalAttackMod = attackMod + skillBonus + conditionMods + otherMods;

  // Defense target: 10 + defender AGI
  const defenseTarget = 10 + defender.abilities.AGI;

  // Roll attack
  const attackRoll = rollDice("d20", rng);
  const attackTotal = attackRoll.natural + totalAttackMod;

  // Check for critical
  const criticalHit = attackRoll.natural === 20;
  const criticalMiss = attackRoll.natural === 1;

  // Determine hit
  const hit = criticalHit || (!criticalMiss && attackTotal >= defenseTarget);

  if (!hit) {
    return {
      hit: false,
      roll: { ...attackRoll, total: attackTotal },
      critical: criticalMiss ? "miss" : undefined,
    };
  }

  // Calculate damage
  const armor = getArmorValue(defender);
  const damageResult = calculateDamage(weapon, attackMod, armor, rng);
  const finalDamage = criticalHit ? damageResult.damage * 2 : damageResult.damage;

  // Calculate remaining HP
  const defenderHpRemaining = defender.hp.current - finalDamage;

  return {
    hit: true,
    roll: { ...attackRoll, total: attackTotal },
    damage: finalDamage,
    critical: criticalHit ? "hit" : undefined,
    defenderHpRemaining,
  };
}
