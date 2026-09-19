/**
 * Core ability system
 *
 * An ability is a named score. Which abilities exist, and their ranges,
 * come from the world's rules (`WorldRulesConfig.abilities`, resolved by
 * `resolveAbilities`): the default set is STR/AGI/WIT/CON, and a world can
 * replace it (e.g. four stats plus three saves on a 0–100 scale). Nothing
 * here hard-codes the default names; validate ids and values against the
 * resolved rules instead.
 */

import { z } from "zod";

/**
 * An ability id, e.g. "STR" or "SANITY". Valid ids come from the world's
 * resolved rules.
 */
export type AbilityName = string;

/**
 * A character's or creature's ability scores, keyed by ability id.
 */
export type Abilities = Record<AbilityName, number>;

/**
 * Structural schema for an abilities record. Ids and value ranges are
 * checked against the world's resolved rules, not here.
 */
export const AbilitiesSchema = z.record(z.string().min(1), z.number().int());
