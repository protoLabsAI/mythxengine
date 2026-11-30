import type { StatEntry } from "../SourcebookPage";

/**
 * Ability scores as a world pack defines them. Worlds declare their own
 * ability set (e.g. cold-salvage's STR/SPD/INT/CMB/SAN/FEAR/BODY), so the
 * keys are whatever the entity carries, not a fixed four.
 */
export type AbilityScores = Record<string, number>;

/**
 * One stat entry per ability key actually present on the entity, in object
 * order. Entity data arrives untyped from the pack, so non-numeric values
 * are skipped rather than rendered as garbage.
 */
export function abilityStatEntries(
  abilities: AbilityScores | undefined,
  format: (value: number) => string | number
): StatEntry[] {
  if (!abilities) return [];
  return Object.entries(abilities)
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
    .map(([label, value]) => ({ label, value: format(value) }));
}
