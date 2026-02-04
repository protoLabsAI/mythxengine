/**
 * Equipment Parsing
 *
 * Pure functions for parsing weapon and armor strings into structured objects.
 */

import { z } from "zod";
import type { AbilityName, Weapon } from "@rpg-mcp/types";

/**
 * Parsed armor result
 */
export interface ParsedArmor {
  name: string;
  value: number;
}

/**
 * Options for weapon parsing
 */
export interface WeaponParseOptions {
  /** Default ability if none specified (default: STR) */
  defaultAbility?: AbilityName;
  /** Default damage if none can be parsed (default: d4) */
  defaultDamage?: string;
}

/**
 * Property keywords that indicate ranged weapons (use AGI by default)
 */
const RANGED_KEYWORDS = ["ranged", "thrown", "bow", "crossbow", "sling"];

/**
 * Ability keywords that can appear in weapon properties
 */
const ABILITY_KEYWORDS: Record<string, AbilityName> = {
  str: "STR",
  agi: "AGI",
  wit: "WIT",
  con: "CON",
  strength: "STR",
  agility: "AGI",
  dexterity: "AGI",
  dex: "AGI",
};

/**
 * Parse a weapon string into a Weapon object
 *
 * Supports formats:
 * - "Longsword" → { name: 'Longsword', damage: 'd4', ability: 'STR' }
 * - "Longsword (d8)" → { name: 'Longsword', damage: 'd8', ability: 'STR' }
 * - "Longbow (d8, ranged)" → { name: 'Longbow', damage: 'd8', ability: 'AGI', properties: ['ranged'] }
 * - "Dagger (d4, finesse)" → { name: 'Dagger', damage: 'd4', ability: 'STR', properties: ['finesse'] }
 * - "Staff (d6, WIT)" → { name: 'Staff', damage: 'd6', ability: 'WIT' }
 * - "Fire Bolt (d10, ranged, WIT)" → { name: 'Fire Bolt', damage: 'd10', ability: 'WIT', properties: ['ranged'] }
 *
 * @param weaponStr - Weapon string to parse
 * @param options - Parse options
 * @returns Parsed Weapon object
 */
export function parseWeaponString(
  weaponStr: string,
  options: WeaponParseOptions = {}
): Weapon {
  const { defaultAbility = "STR", defaultDamage = "d4" } = options;

  // Trim whitespace
  const trimmed = weaponStr.trim();

  // Try to match "Name (properties)" format
  const match = trimmed.match(/^(.+?)\s*\(([^)]+)\)$/);

  if (!match) {
    // No parentheses - just a name
    return {
      name: trimmed,
      damage: defaultDamage,
      ability: defaultAbility,
    };
  }

  const name = match[1].trim();
  const propsStr = match[2];

  // Split properties by comma
  const props = propsStr.split(",").map((p) => p.trim().toLowerCase());

  // Extract damage dice (anything matching dN or NdN pattern)
  let damage = defaultDamage;
  const diceRegex = /^\d*d\d+$/;
  const diceProps = props.filter((p) => diceRegex.test(p));
  if (diceProps.length > 0) {
    damage = diceProps[0];
  }

  // Check for explicit ability override first
  let explicitAbility: AbilityName | null = null;
  for (const prop of props) {
    const abilityMatch = ABILITY_KEYWORDS[prop];
    if (abilityMatch) {
      explicitAbility = abilityMatch;
      break;
    }
  }

  // Determine final ability: explicit > ranged inference > default
  let ability: AbilityName;
  if (explicitAbility) {
    ability = explicitAbility;
  } else {
    // If no explicit ability, check for ranged keyword to use AGI
    const hasRanged = props.some((p) =>
      RANGED_KEYWORDS.some((kw) => p.includes(kw))
    );
    ability = hasRanged ? "AGI" : defaultAbility;
  }

  // Extract properties (non-dice, non-ability)
  const properties = props.filter(
    (p) => !diceRegex.test(p) && !ABILITY_KEYWORDS[p]
  );

  const result: Weapon = {
    name,
    damage,
    ability,
  };

  if (properties.length > 0) {
    result.properties = properties;
  }

  return result;
}

/**
 * Parse an armor string into a ParsedArmor object
 *
 * Supports formats:
 * - "Chainmail (3)" → { name: 'Chainmail', value: 3 }
 * - "Leather (+1)" → { name: 'Leather', value: 1 }
 * - "Light armor (+2 defense)" → { name: 'Light armor', value: 2 }
 * - "Robes" → { name: 'Robes', value: 0 }
 *
 * @param armorStr - Armor string to parse
 * @returns Parsed armor object
 */
export function parseArmorString(armorStr: string): ParsedArmor {
  const trimmed = armorStr.trim();

  // Try "Name (value)" format - handles internal whitespace
  const parenMatch = trimmed.match(/^(.+?)\s*\(\s*(\+?\d+)\s*\)$/);
  if (parenMatch) {
    return {
      name: parenMatch[1].trim(),
      value: parseInt(parenMatch[2].replace("+", ""), 10),
    };
  }

  // Try "Name (+N ...)" format with description
  const plusMatch = trimmed.match(/^(.+?)\s*\(\s*\+(\d+).*\)$/);
  if (plusMatch) {
    return {
      name: plusMatch[1].trim(),
      value: parseInt(plusMatch[2], 10),
    };
  }

  // No value found - just a name
  return {
    name: trimmed,
    value: 0,
  };
}

/**
 * Parse multiple weapon strings
 *
 * @param weapons - Array of weapon strings
 * @param options - Parse options
 * @returns Array of parsed Weapon objects
 */
export function parseWeapons(
  weapons: string[],
  options: WeaponParseOptions = {}
): Weapon[] {
  return weapons.map((w) => parseWeaponString(w, options));
}

/**
 * Format a weapon object back to string representation
 *
 * @param weapon - Weapon object
 * @param options - Parse options to determine defaults (for round-trip consistency)
 * @returns Formatted string like "Longsword (d8)" or just "Dagger" for simple defaults
 */
export function formatWeaponString(
  weapon: Weapon,
  options: WeaponParseOptions = {}
): string {
  const { defaultAbility = "STR", defaultDamage = "d4" } = options;

  const hasProperties = weapon.properties && weapon.properties.length > 0;
  const hasNonDefaultAbility = weapon.ability !== defaultAbility;
  const hasNonDefaultDamage = weapon.damage !== defaultDamage;

  // Skip parentheses for simple weapons with all defaults
  if (!hasProperties && !hasNonDefaultAbility && !hasNonDefaultDamage) {
    return weapon.name;
  }

  const parts: string[] = [weapon.damage];

  if (hasProperties) {
    parts.push(...weapon.properties!);
  }

  // Only include ability if not the default
  if (hasNonDefaultAbility) {
    parts.push(weapon.ability);
  }

  return `${weapon.name} (${parts.join(", ")})`;
}

/**
 * Format an armor object back to string representation
 *
 * @param armor - Armor object
 * @returns Formatted string like "Chainmail (3)"
 */
export function formatArmorString(armor: ParsedArmor): string {
  if (armor.value === 0) {
    return armor.name;
  }
  return `${armor.name} (${armor.value})`;
}

// ============================================================================
// Validation Schemas
// ============================================================================

/**
 * Schema for weapon string validation at boundaries
 *
 * Valid formats:
 * - "Name" (simple name without parentheses)
 * - "Name (props...)" (name with property list)
 */
export const WeaponStringSchema = z.string().refine(
  (val) => {
    const trimmed = val.trim();
    if (!trimmed) return false;

    // No parentheses - just a name (valid)
    if (!trimmed.includes("(")) return trimmed.length > 0;

    // Has parentheses - validate format
    const match = trimmed.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (!match) return false;

    // Must have non-empty name
    if (!match[1].trim()) return false;

    // Parentheses must contain something
    return match[2].trim().length > 0;
  },
  { message: "Invalid weapon string format" }
);

/**
 * Schema for armor string validation at boundaries
 *
 * Valid formats:
 * - "Name" (simple name without parentheses)
 * - "Name (N)" or "Name (+N)" (name with numeric value)
 * - "Name (+N ...)" (name with value and description)
 */
export const ArmorStringSchema = z.string().refine(
  (val) => {
    const trimmed = val.trim();
    if (!trimmed) return false;

    // No parentheses - just a name (valid)
    if (!trimmed.includes("(")) return trimmed.length > 0;

    // Has parentheses - validate format (must contain a number)
    const match = trimmed.match(/^(.+?)\s*\(\s*\+?\d+.*\)$/);
    return match !== null && match[1].trim().length > 0;
  },
  { message: "Invalid armor string format" }
);
