/**
 * A new character's ability scores come from its world's rules (#1245),
 * not the engine's default ability set.
 */
import {
  AbilitiesSchema,
  resolveAbilities,
  type Abilities,
  type WorldRulesConfig,
} from "@mythxengine/types";
import { z } from "zod";

/** An archetype's `starting.abilities`, as stored in a compiled pack. */
export const ArchetypeAbilitiesSchema = AbilitiesSchema.optional();

/**
 * One entry per ability the world defines, in the world's order: the
 * archetype's value when it has one, else the definition's `defaultValue`.
 * Archetype keys the world does not define are dropped.
 */
export function buildCharacterAbilities(
  starting: z.infer<typeof ArchetypeAbilitiesSchema>,
  worldRules: WorldRulesConfig | undefined
): Abilities {
  const abilities: Abilities = {};
  for (const definition of resolveAbilities(worldRules?.abilities)) {
    abilities[definition.id] = starting?.[definition.id] ?? definition.defaultValue;
  }
  return abilities;
}
