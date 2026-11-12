/**
 * Rules Configuration System
 *
 * Allows world packs to extend or override base game rules,
 * enabling genre-specific mechanics while keeping a generic base.
 *
 * @example Basic usage - keep defaults
 * ```ts
 * // No rules config = use all defaults
 * const worldPack = { meta: {...}, archetypes: {...} };
 * ```
 *
 * @example Add stress tracking
 * ```ts
 * const worldPack = {
 *   rules: {
 *     abilities: {
 *       add: [{ id: "STRESS", name: "Stress", minValue: 0, maxValue: 20, defaultValue: 2 }]
 *     }
 *   }
 * };
 * ```
 *
 * @example A d100 roll-under horror system
 * ```ts
 * const worldPack = {
 *   rules: {
 *     abilities: {
 *       replace: [
 *         { id: "STR", name: "Strength", minValue: 10, maxValue: 80, defaultValue: 30 },
 *         { id: "SPD", name: "Speed", minValue: 10, maxValue: 80, defaultValue: 30 },
 *         // ... etc
 *       ]
 *     },
 *     mechanics: {
 *       rollUnder: { enabled: true, dice: "d100" }
 *     },
 *     customTests: {
 *       tests: [{ id: "panic", name: "Panic Check", ... }]
 *     }
 *   }
 * };
 * ```
 */

// Re-export all rule types
export * from "./abilities.js";
export * from "./difficulties.js";
export * from "./mechanics.js";
export * from "./custom-tests.js";

// Import for the main config type
import type { AbilitiesConfig, AbilityDefinition } from "./abilities.js";
import type { DifficultiesConfig, DifficultyDefinition } from "./difficulties.js";
import type { MechanicsConfig, ResolvedMechanics } from "./mechanics.js";
import type { CustomTestsConfig, CustomTestDefinition } from "./custom-tests.js";

import { resolveAbilities, BASE_ABILITIES } from "./abilities.js";
import { resolveDifficulties } from "./difficulties.js";
import { resolveMechanics, BASE_HEALTH, BASE_EQUIPMENT_PARSING } from "./mechanics.js";
import { isRollableStressAmount } from "../game/stress.js";

/**
 * Complete rules configuration for a world pack
 */
export interface WorldRulesConfig {
  /**
   * Override or extend ability definitions.
   * Use to add stress/sanity tracking or replace the base 4 abilities entirely.
   */
  abilities?: AbilitiesConfig;

  /**
   * Override or extend difficulty levels.
   * Use to add intermediate difficulties or change the scale.
   */
  difficulties?: DifficultiesConfig;

  /**
   * Override core mechanics like defense formula, criticals, etc.
   * Use for d100 systems, different crit ranges, etc.
   */
  mechanics?: MechanicsConfig;

  /**
   * Define custom test types like panic checks, sanity rolls, etc.
   * These can be triggered automatically or called manually.
   */
  customTests?: CustomTestsConfig;
}

/**
 * Fully resolved rules with all defaults applied
 */
export interface ResolvedRules {
  /** All ability definitions */
  abilities: AbilityDefinition[];
  /** Ability lookup by ID */
  abilityMap: Map<string, AbilityDefinition>;
  /** Ability rolled for a test that names neither an ability nor a skill */
  defaultTestAbility: string;
  /** All difficulty definitions */
  difficulties: DifficultyDefinition[];
  /** Difficulty lookup by ID */
  difficultyMap: Map<string, DifficultyDefinition>;
  /** Resolved mechanics */
  mechanics: ResolvedMechanics;
  /** Custom test definitions */
  customTests: CustomTestDefinition[];
  /** Custom test lookup by ID */
  customTestMap: Map<string, CustomTestDefinition>;
}

/**
 * Resolve a world's rules configuration into fully resolved rules
 *
 * @param config - The world's rules configuration (or undefined for defaults)
 * @returns Fully resolved rules with all defaults applied
 */
export function resolveRules(config?: WorldRulesConfig): ResolvedRules {
  const abilities = resolveAbilities(config?.abilities);
  const difficulties = resolveDifficulties(config?.difficulties);
  const mechanics = applyAbilityRoles(
    resolveMechanics(config?.mechanics),
    abilities,
    config?.mechanics
  );
  const customTests = config?.customTests?.tests ?? [];

  return {
    abilities,
    abilityMap: new Map(abilities.map((a) => [a.id, a])),
    defaultTestAbility: pickDefaultTestAbility(abilities),
    difficulties,
    difficultyMap: new Map(difficulties.map((d) => [d.id, d])),
    mechanics,
    customTests,
    customTestMap: new Map(customTests.map((t) => [t.id, t])),
  };
}

/**
 * The ability rolled for a test that names neither an ability nor a skill:
 * the one flagged `usage.defaultTest`, else the first stat, else the first
 * ability. For the default set this is WIT.
 */
function pickDefaultTestAbility(abilities: AbilityDefinition[]): string {
  const flagged = abilities.find((a) => a.usage?.defaultTest === true);
  const firstStat = abilities.find((a) => (a.category ?? "stat") === "stat");
  const picked = flagged ?? firstStat ?? abilities[0];
  if (!picked) {
    throw new Error("A world needs at least one ability");
  }
  return picked.id;
}

/**
 * Point the mechanics' ability references (defense, the weapon-parsing
 * defaults and keywords) at the world's own abilities, using their
 * `usage` flags, unless the world's config sets them explicitly. For the
 * default ability set this yields the same choices as the base mechanics
 * (defense AGI, melee STR, ranged AGI).
 */
function applyAbilityRoles(
  mechanics: ResolvedMechanics,
  abilities: AbilityDefinition[],
  config?: MechanicsConfig
): ResolvedMechanics {
  const ids = new Set(abilities.map((a) => a.id));
  const withUsage = (flag: "defense" | "meleeAttack" | "rangedAttack") =>
    abilities.find((a) => a.usage?.[flag] === true)?.id;

  const defenseAbility =
    config?.defense?.ability !== undefined ? config.defense.ability : withUsage("defense");

  const explicitParsing = config?.equipmentParsing ?? {};
  const melee =
    explicitParsing.defaultMeleeAbility ??
    withUsage("meleeAttack") ??
    pickDefaultTestAbility(abilities);
  const ranged = explicitParsing.defaultRangedAbility ?? withUsage("rangedAttack") ?? melee;

  let abilityKeywords = mechanics.equipmentParsing.abilityKeywords;
  if (!explicitParsing.abilityKeywords) {
    abilityKeywords = {};
    for (const [word, id] of Object.entries(BASE_EQUIPMENT_PARSING.abilityKeywords)) {
      if (ids.has(id)) abilityKeywords[word] = id;
    }
    // An ability's id and name also mark a weapon property as that ability,
    // unless the word already means "ranged" (e.g. an ability named "Ranged")
    const ranged = new Set(mechanics.equipmentParsing.rangedKeywords.map((k) => k.toLowerCase()));
    for (const ability of abilities) {
      for (const word of [ability.id.toLowerCase(), ability.name.toLowerCase()]) {
        if (!ranged.has(word)) abilityKeywords[word] = ability.id;
      }
    }
  }

  return {
    ...mechanics,
    defense: { ...mechanics.defense, ability: defenseAbility },
    equipmentParsing: {
      ...mechanics.equipmentParsing,
      defaultMeleeAbility: melee,
      defaultRangedAbility: ranged,
      abilityKeywords,
    },
  };
}

/**
 * Get the default rules (no configuration)
 */
export function getDefaultRules(): ResolvedRules {
  return resolveRules(undefined);
}

/**
 * A roll-under test die is one plain die ("d100", "1d20"). The roll is the
 * raw face against the target, so a flat modifier ("d100-1") or a dice pool
 * ("2d10") has nowhere to go and would be silently ignored (#801). The world
 * schema and {@link validateRulesConfig} both refuse anything else.
 */
export const TEST_DIE_PATTERN = /^1?d\d+$/i;

/**
 * Validate that a rules configuration is valid
 *
 * @param config - The configuration to validate
 * @returns Array of validation errors (empty if valid)
 */
export function validateRulesConfig(config: WorldRulesConfig): string[] {
  const errors: string[] = [];

  // Validate abilities. The same checks apply wherever a world declares
  // one: an added ability with an inverted range breaks the same way a
  // replaced one does.
  const checkAbilities = (abilities: AbilityDefinition[], seen: Set<string>): void => {
    for (const ability of abilities) {
      if (seen.has(ability.id)) {
        errors.push(`Duplicate ability ID: ${ability.id}`);
      }
      seen.add(ability.id);
      if (ability.minValue >= ability.maxValue) {
        errors.push(`Ability ${ability.id}: minValue must be less than maxValue`);
      }
      if (ability.defaultValue < ability.minValue || ability.defaultValue > ability.maxValue) {
        errors.push(`Ability ${ability.id}: defaultValue must be between minValue and maxValue`);
      }
    }
  };

  if (config.abilities?.replace) {
    if (config.abilities.add || config.abilities.override) {
      errors.push("Cannot use 'replace' together with 'add' or 'override'");
    }
    if (config.abilities.replace.length === 0) {
      errors.push("abilities.replace cannot be empty");
    }
    checkAbilities(config.abilities.replace, new Set<string>());
  }

  if (config.abilities?.add) {
    const baseIds = new Set(BASE_ABILITIES.map((a) => a.id));
    for (const ability of config.abilities.add) {
      if (baseIds.has(ability.id)) {
        errors.push(`Cannot add ability ${ability.id}: conflicts with base ability`);
      }
    }
    checkAbilities(config.abilities.add, new Set<string>());
  }

  if (config.abilities?.override) {
    const baseIds = new Set(BASE_ABILITIES.map((a) => a.id));
    for (const id of Object.keys(config.abilities.override)) {
      if (!baseIds.has(id)) {
        errors.push(`Cannot override ability ${id}: not a base ability`);
      }
    }
  }

  // Tools match ability ids case-insensitively ("str" names STR), so no two
  // of a world's ids may differ only by case.
  const resolvedAbilities = resolveAbilities(config.abilities);
  const byLowerCase = new Map<string, string>();
  for (const { id } of resolvedAbilities) {
    const other = byLowerCase.get(id.toLowerCase());
    if (other !== undefined && other !== id) {
      errors.push(`Ability IDs ${other} and ${id} differ only by case`);
    }
    byLowerCase.set(id.toLowerCase(), id);
  }

  // Every ability reference in the config must name an ability this world has
  const abilityIds = new Set(resolvedAbilities.map((a) => a.id));
  const checkRef = (where: string, id: string | undefined) => {
    if (id !== undefined && !abilityIds.has(id)) {
      errors.push(`${where} refers to unknown ability ${id}`);
    }
  };
  checkRef("mechanics.defense.ability", config.mechanics?.defense?.ability);
  const parsing = config.mechanics?.equipmentParsing;
  checkRef("mechanics.equipmentParsing.defaultMeleeAbility", parsing?.defaultMeleeAbility);
  checkRef("mechanics.equipmentParsing.defaultRangedAbility", parsing?.defaultRangedAbility);
  for (const [word, id] of Object.entries(parsing?.abilityKeywords ?? {})) {
    checkRef(`mechanics.equipmentParsing.abilityKeywords.${word}`, id);
  }
  for (const test of config.customTests?.tests ?? []) {
    checkRef(`Custom test ${test.id}: roll.ability`, test.roll.ability);
    checkRef(`Custom test ${test.id}: roll.underAbility`, test.roll.underAbility);
    checkRef(`Custom test ${test.id}: thresholdTrigger.ability`, test.thresholdTrigger?.ability);
  }

  // Validate difficulties
  if (config.difficulties?.replace) {
    if (config.difficulties.replace.length === 0) {
      errors.push("difficulties.replace cannot be empty");
    }
    const ids = new Set<string>();
    for (const diff of config.difficulties.replace) {
      if (ids.has(diff.id)) {
        errors.push(`Duplicate difficulty ID: ${diff.id}`);
      }
      ids.add(diff.id);
    }
  }

  // Validate mechanics
  // Combat: an attack check in a roll-under world is measured against the
  // attacker's own target, so a defense target has nothing to say
  const combat = config.mechanics?.combat;
  if (
    combat?.attack === "check" &&
    combat.defense === "target" &&
    config.mechanics?.rollUnder?.enabled
  ) {
    errors.push(
      'combat.defense "target" has no meaning when attacks are checks in a roll-under world: the target comes from the attacker (use "none" or "opposed")'
    );
  }

  // A roll-under test is the raw face against the target, so a modifier or a
  // dice pool in the test die would be silently ignored (#801)
  const testDie = config.mechanics?.rollUnder;
  if (testDie?.enabled && !TEST_DIE_PATTERN.test(testDie.dice)) {
    errors.push(
      `mechanics.rollUnder.dice "${testDie.dice}" must be a single die with no modifier, like "d100"`
    );
  }
  if (config.mechanics?.criticals) {
    const { successOn, failureOn, alwaysFail, alwaysSucceed } = config.mechanics.criticals;
    if (successOn && failureOn) {
      const overlap = successOn.filter((n) => failureOn.includes(n));
      if (overlap.length > 0) {
        errors.push(`Critical success and failure ranges overlap: ${overlap.join(", ")}`);
      }
    }
    for (const [name, ranges] of [
      ["alwaysFail", alwaysFail],
      ["alwaysSucceed", alwaysSucceed],
    ] as const) {
      for (const [min, max] of ranges ?? []) {
        if (min > max) errors.push(`criticals.${name} range [${min}, ${max}] is inverted`);
      }
    }
    const both = (alwaysFail ?? []).flatMap(([aMin, aMax]) =>
      (alwaysSucceed ?? []).filter(([bMin, bMax]) => aMin <= bMax && bMin <= aMax)
    );
    if (both.length > 0) {
      errors.push("criticals.alwaysFail and alwaysSucceed ranges overlap");
    }
    // An unconditional critical can't sit in the opposite band
    const within = (n: number, ranges: [number, number][] | undefined) =>
      (ranges ?? []).some(([min, max]) => n >= min && n <= max);
    const contradicted = [
      ...(successOn ?? []).filter((n) => within(n, alwaysFail)),
      ...(failureOn ?? []).filter((n) => within(n, alwaysSucceed)),
    ];
    if (contradicted.length > 0) {
      errors.push(
        `criticals: ${contradicted.join(", ")} can't be a critical of one kind inside a band that forces the other`
      );
    }
    // The test die: a band that misses it entirely, or doubles on a die
    // without two digits, is a mistake
    const rollUnder = config.mechanics.rollUnder;
    const dieSides = rollUnder?.enabled ? Number(/d(\d+)\s*$/i.exec(rollUnder.dice)?.[1]) : 20;
    if (Number.isFinite(dieSides)) {
      const low = rollUnder?.enabled && rollUnder.zeroBased ? 0 : 1;
      const high = low + dieSides - 1;
      for (const [name, ranges] of [
        ["alwaysFail", alwaysFail],
        ["alwaysSucceed", alwaysSucceed],
      ] as const) {
        for (const [min, max] of ranges ?? []) {
          if (max < low || min > high) {
            errors.push(
              `criticals.${name} range [${min}, ${max}] misses the test die (${low}–${high})`
            );
          }
        }
      }
      if (config.mechanics.criticals.doubles && dieSides !== 100) {
        errors.push("criticals.doubles needs a d100 test die (mechanics.rollUnder.dice)");
      }
    }
  }

  // Validate custom tests
  if (config.customTests?.tests) {
    const ids = new Set<string>();
    for (const test of config.customTests.tests) {
      if (ids.has(test.id)) {
        errors.push(`Duplicate custom test ID: ${test.id}`);
      }
      ids.add(test.id);

      if (!test.roll.dice) {
        errors.push(`Custom test ${test.id}: roll.dice is required`);
      }

      if (!test.outcomes.success && !test.outcomes.failure) {
        errors.push(`Custom test ${test.id}: at least success or failure outcome is required`);
      }

      for (const [name, outcome] of Object.entries(test.outcomes)) {
        if (outcome?.table && !outcome.table.useCheckRoll && !outcome.table.dice) {
          errors.push(
            `Custom test ${test.id}: the ${name} table needs dice, or useCheckRoll to reuse the check's roll`
          );
        }
        // A stress amount must be a number or plain dice, or it would
        // throw when the effect lands
        const effects = [
          ...(outcome?.effects ?? []),
          ...(outcome?.table?.entries.flatMap((e) => e.effects ?? []) ?? []),
        ];
        for (const effect of effects) {
          if (effect.type === "MODIFY_STRESS" && !isRollableStressAmount(effect.amount)) {
            errors.push(
              `Custom test ${test.id}: the ${name} outcome's stress amount "${effect.amount}" is not a number or dice`
            );
          }
        }
      }
    }
  }

  // Health and Wounds: tables must be rollable and cover their dice, and
  // the default type and death-save test must exist
  const health = config.mechanics?.health;
  if (health) {
    const woundDice = health.woundDice ?? BASE_HEALTH.woundDice;
    if (!diceRange(woundDice)) {
      errors.push(`mechanics.health.woundDice "${woundDice}" is not a dice expression`);
    }
    const tables = health.woundTables ?? {};
    for (const [type, table] of Object.entries(tables)) {
      const range = diceRange(table.dice ?? woundDice);
      if (!range) {
        errors.push(`Wound table ${type}: "${table.dice}" is not a dice expression`);
        continue;
      }
      for (let roll = range[0]; roll <= range[1]; roll++) {
        const rows = table.entries.filter((e) => roll >= e.min && roll <= e.max).length;
        if (rows !== 1) {
          errors.push(
            `Wound table ${type}: a roll of ${roll} matches ${rows === 0 ? "no row" : `${rows} rows`}`
          );
          break;
        }
      }
    }
    const hasTable = (t: string) =>
      Object.keys(tables).some((k) => k.toLowerCase() === t.toLowerCase());
    if (health.defaultDamageType && !hasTable(health.defaultDamageType)) {
      errors.push(
        `mechanics.health.defaultDamageType ${health.defaultDamageType} has no wound table`
      );
    }
    const testIds = new Set((config.customTests?.tests ?? []).map((t) => t.id));
    if (health.deathSaveTestId && !testIds.has(health.deathSaveTestId)) {
      errors.push(
        `mechanics.health.deathSaveTestId ${health.deathSaveTestId} is not a custom test`
      );
    }
  }

  return errors;
}

/**
 * The lowest and highest totals of a plain dice expression like "1d10" or
 * "2d6+1", or undefined when it isn't one
 */
function diceRange(expression: string): [number, number] | undefined {
  const match = /^\s*(\d*)d(\d+)\s*(?:([+-])\s*(\d+))?\s*$/i.exec(expression);
  if (!match) return undefined;
  const count = match[1] ? Number(match[1]) : 1;
  const sides = Number(match[2]);
  const modifier = match[4] ? (match[3] === "-" ? -1 : 1) * Number(match[4]) : 0;
  if (count < 1 || sides < 1) return undefined;
  return [count + modifier, count * sides + modifier];
}

/**
 * Check if a rules config uses roll-under mechanics
 */
export function isRollUnderSystem(config?: WorldRulesConfig): boolean {
  return config?.mechanics?.rollUnder?.enabled ?? false;
}

/**
 * Get ability IDs from a rules config
 */
export function getAbilityIds(config?: WorldRulesConfig): string[] {
  const abilities = resolveAbilities(config?.abilities);
  return abilities.map((a) => a.id);
}
