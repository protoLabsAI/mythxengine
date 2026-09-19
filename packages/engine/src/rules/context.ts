/**
 * Rules Context
 *
 * Provides resolved rules to engine functions.
 * When no rules context is provided, default rules are used.
 */

import {
  type ResolvedRules,
  type ResolvedMechanics,
  type CriticalsConfig,
  type DamageConfig,
  type FitdConfig,
  type AbilityDefinition,
  type WorldRulesConfig,
  resolveRules,
  validateRulesConfig,
  isCriticalSuccess,
  isCriticalFailure,
  BASE_FITD,
} from "@mythxengine/types";
import type { WeaponParseOptions } from "../equipment/parser.js";

/**
 * Rules context for engine functions
 */
export interface RulesContext {
  /** Fully resolved rules */
  rules: ResolvedRules;
}

// Cached default rules (module-level singleton)
let defaultRulesCache: ResolvedRules | null = null;

/**
 * Get or create default rules (cached)
 */
export function getDefaultRulesContext(): RulesContext {
  if (!defaultRulesCache) {
    defaultRulesCache = resolveRules();
  }
  return { rules: defaultRulesCache };
}

/**
 * Reset the default rules cache.
 * Intended for test isolation - call in beforeEach/afterEach to prevent
 * test pollution from cached state.
 */
export function resetDefaultRulesCache(): void {
  defaultRulesCache = null;
}

/**
 * Create a rules context from a world pack's rules config
 * @throws Error if rulesConfig is invalid
 */
export function createRulesContext(rulesConfig?: unknown): RulesContext {
  if (!rulesConfig) {
    return getDefaultRulesContext();
  }

  // Basic structure check
  if (typeof rulesConfig !== "object" || rulesConfig === null) {
    throw new Error("rulesConfig must be an object");
  }

  // Validate the config
  const config = rulesConfig as WorldRulesConfig;
  const errors = validateRulesConfig(config);
  if (errors.length > 0) {
    throw new Error(`Invalid rules config: ${errors.join("; ")}`);
  }

  return { rules: resolveRules(config) };
}

/**
 * Get the mechanics config from rules context
 */
export function getMechanics(ctx: RulesContext): ResolvedMechanics {
  return ctx.rules.mechanics;
}

/**
 * Get the criticals config from rules context
 */
export function getCriticals(ctx: RulesContext): CriticalsConfig {
  return ctx.rules.mechanics.criticals;
}

/**
 * Check if a natural roll is a critical success using rules context
 */
export function checkCriticalSuccess(ctx: RulesContext, natural: number): boolean {
  return isCriticalSuccess(natural, ctx.rules.mechanics.criticals);
}

/**
 * Check if a natural roll is a critical failure using rules context
 */
export function checkCriticalFailure(ctx: RulesContext, natural: number): boolean {
  return isCriticalFailure(natural, ctx.rules.mechanics.criticals);
}

/**
 * The world's id for an ability named in any case ("str" → "STR"), or
 * undefined when the world doesn't define it. The match is unambiguous:
 * `validateRulesConfig` rejects ids that differ only by case.
 */
export function resolveAbilityId(ctx: RulesContext, abilityId: string): string | undefined {
  if (ctx.rules.abilityMap.has(abilityId)) return abilityId;
  const lower = abilityId.toLowerCase();
  return ctx.rules.abilities.find((a) => a.id.toLowerCase() === lower)?.id;
}

/**
 * Get ability definition by ID (in any case)
 */
export function getAbilityDefinition(
  ctx: RulesContext,
  abilityId: string
): AbilityDefinition | undefined {
  const id = resolveAbilityId(ctx, abilityId);
  return id === undefined ? undefined : ctx.rules.abilityMap.get(id);
}

/**
 * Check if an ability ID (in any case) is valid in this rules context
 */
export function isValidAbility(ctx: RulesContext, abilityId: string): boolean {
  return resolveAbilityId(ctx, abilityId) !== undefined;
}

/**
 * The world's id for an ability named in any case. Throws, naming the
 * world's abilities, when it doesn't define one.
 */
export function requireKnownAbility(ctx: RulesContext, abilityId: string): string {
  const id = resolveAbilityId(ctx, abilityId);
  if (id === undefined) {
    const known = ctx.rules.abilities.map((a) => a.id).join(", ");
    throw new Error(`Unknown ability "${abilityId}". This world's abilities are: ${known}.`);
  }
  return id;
}

/**
 * A score record rekeyed to the world's ids, for scores a caller named in
 * any case (`{ str: 30 }` → `{ STR: 30 }`). Keys the world doesn't define,
 * or that would collide with a score already given, are kept as they are
 * for `checkAbilityScores` to report.
 */
export function normalizeAbilityScores(
  ctx: RulesContext,
  scores: Record<string, number>
): Record<string, number> {
  // Scores under the world's own ids first, so `{ str: 1, STR: 2 }` keeps
  // STR 2 and reports str rather than silently overwriting one with the other
  const exact = (key: string) => ctx.rules.abilityMap.has(key);
  const entries = Object.entries(scores).sort(([a], [b]) => Number(exact(b)) - Number(exact(a)));
  const normalized: Record<string, number> = {};
  for (const [key, value] of entries) {
    const id = resolveAbilityId(ctx, key);
    normalized[id === undefined || Object.hasOwn(normalized, id) ? key : id] = value;
  }
  return normalized;
}

/**
 * Problems with a full set of ability scores (a character sheet or stat
 * block) for this world: ids it doesn't define, abilities it defines that
 * are missing, and scores outside an ability's range. Empty when valid.
 * Keys must be the world's ids exactly (stored data is matched exactly);
 * run tool input through `normalizeAbilityScores` first.
 */
export function checkAbilityScores(ctx: RulesContext, scores: Record<string, number>): string[] {
  const problems: string[] = [];
  for (const [id, value] of Object.entries(scores)) {
    const definition = ctx.rules.abilityMap.get(id);
    if (!definition) {
      const canonical = resolveAbilityId(ctx, id);
      problems.push(
        canonical === undefined
          ? `unknown ability ${id}`
          : `unknown ability ${id} (this world's id is ${canonical})`
      );
    } else if (value < definition.minValue || value > definition.maxValue) {
      problems.push(`${id} ${value} is outside ${definition.minValue}..${definition.maxValue}`);
    }
  }
  for (const definition of ctx.rules.abilities) {
    if (!Object.hasOwn(scores, definition.id)) problems.push(`missing ${definition.id}`);
  }
  return problems;
}

/**
 * A combatant's score for an ability, checked against the world's rules.
 * An id the world doesn't define, or a score the combatant doesn't have, is
 * an error rather than a silent NaN.
 *
 * @param who - Name used in the error message
 */
export function getAbilityScore(
  ctx: RulesContext,
  abilities: Record<string, number>,
  abilityId: string,
  who: string
): number {
  const id = requireKnownAbility(ctx, abilityId);
  const score = abilities[id];
  if (score === undefined) {
    throw new Error(`${who} has no ${id} score.`);
  }
  return score;
}

/**
 * The ability added to defense, if any: the world's `defense.ability`, or
 * the ability flagged `usage.defense` (AGI for the default set). A world
 * with neither defends with the base value alone.
 */
export function getDefenseAbility(ctx: RulesContext): string | undefined {
  return ctx.rules.mechanics.defense.ability;
}

/**
 * The ability added to initiative, if any: the first ability flagged
 * `usage.initiative` (AGI for the default set). A world without one rolls
 * initiative on the die alone.
 */
export function getInitiativeAbility(ctx: RulesContext): string | undefined {
  return ctx.rules.abilities.find((a) => a.usage?.initiative === true)?.id;
}

/**
 * Get the base defense value
 */
export function getBaseDefense(ctx: RulesContext): number {
  return ctx.rules.mechanics.defense.base;
}

/**
 * Calculate defense target for a defender
 */
export function calculateDefenseTarget(
  ctx: RulesContext,
  defenderAbilities: Record<string, number>
): number {
  const { base, ability } = ctx.rules.mechanics.defense;
  const abilityMod = ability ? (defenderAbilities[ability] ?? 0) : 0;
  return base + abilityMod;
}

/**
 * Get the damage config from rules context
 */
export function getDamageConfig(ctx: RulesContext): DamageConfig {
  return ctx.rules.mechanics.damage;
}

/**
 * Get resistance multiplier from rules
 */
export function getResistanceMultiplier(ctx: RulesContext): number {
  return ctx.rules.mechanics.resistanceMultiplier;
}

/**
 * Get vulnerability multiplier from rules
 */
export function getVulnerabilityMultiplier(ctx: RulesContext): number {
  return ctx.rules.mechanics.vulnerabilityMultiplier;
}

/**
 * Check if this is a roll-under system.
 * Defensive: a malformed RulesContext (missing `mechanics`) returns
 * the default-system answer (false) instead of crashing — see
 * docs/audits/chat-flow-audit.md and the chat-harness battle-test
 * that surfaced this with a "Cannot read properties of undefined
 * (reading 'rollUnder')" stack from the chat agent.
 */
export function isRollUnder(ctx: RulesContext): boolean {
  return ctx.rules?.mechanics?.rollUnder?.enabled ?? false;
}

/**
 * Which parts of the Forged-in-the-Dark layer this world uses.
 * Defensive against partial RulesContext (see `isRollUnder`): anything the
 * context doesn't set is on, as in the default world.
 */
export function getFitd(ctx: RulesContext): FitdConfig {
  return { ...BASE_FITD, ...ctx.rules?.mechanics?.fitd };
}

/**
 * Throw unless this world lets stress be spent (push, resist, flashback).
 *
 * @param action - What was attempted, for the message (e.g. "Pushing a roll")
 */
export function requireStressSpends(ctx: RulesContext, action: string): void {
  if (!getFitd(ctx).stressSpends) {
    throw new Error(
      `${action} isn't part of this world's rules: it doesn't spend stress (mechanics.fitd.stressSpends is off).`
    );
  }
}

/**
 * Whether roll-under test dice read 0-based (d100 = 00–99, d10 = 0–9).
 * Only meaningful when roll-under is enabled.
 * Defensive against partial RulesContext (see `isRollUnder`).
 */
export function usesZeroBasedTestDice(ctx: RulesContext): boolean {
  const rollUnder = ctx.rules?.mechanics?.rollUnder;
  return (rollUnder?.enabled ?? false) && (rollUnder?.zeroBased ?? false);
}

/**
 * Get the dice to use for tests (d20 or d100 for roll-under).
 * Defensive against partial RulesContext (see `isRollUnder`).
 */
export function getTestDice(ctx: RulesContext): string {
  return ctx.rules?.mechanics?.rollUnder?.enabled
    ? (ctx.rules.mechanics.rollUnder.dice ?? "d20")
    : "d20";
}

/**
 * Build {@link WeaponParseOptions} from a rules context. Use this when
 * calling the equipment parser so worlds can override keyword sets and
 * defaults via `MechanicsConfig.equipmentParsing`. Ability ids stay as
 * `string` end-to-end so worlds with custom abilities work correctly.
 */
export function getWeaponParseOptions(ctx: RulesContext): WeaponParseOptions {
  const cfg = ctx.rules.mechanics.equipmentParsing;
  return {
    rangedKeywords: cfg.rangedKeywords,
    abilityKeywords: cfg.abilityKeywords,
    defaultAbility: cfg.defaultMeleeAbility,
    defaultRangedAbility: cfg.defaultRangedAbility,
    defaultDamage: cfg.defaultDamage,
  };
}
