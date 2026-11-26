/**
 * Session character resolution shared by the dice tools.
 *
 * Tool schemas ask for the character's UUID, but agents routinely pass the
 * character's display name instead. Resolution tries the exact id first,
 * then falls back to a case-insensitive name match — the mistake is
 * consistent enough that hard-failing wastes a turn round-trip and the agent
 * keeps re-trying with the same wrong arg.
 */

import type { Character } from "@mythxengine/types";

export type SessionCharacterMatch =
  | { kind: "found"; character: Character }
  | { kind: "ambiguous"; count: number }
  | { kind: "missing" };

/**
 * Non-throwing lookup: exact id (own keys only, so "__proto__",
 * "constructor" or "toString" never resolve to an Object.prototype
 * member), then a case-insensitive, trimmed display-name match.
 */
export function matchSessionCharacter(
  characters: Record<string, Character>,
  characterId: string
): SessionCharacterMatch {
  if (Object.hasOwn(characters, characterId)) {
    return { kind: "found", character: characters[characterId] };
  }
  const lookup = characterId.trim().toLowerCase();
  const matches = Object.values(characters).filter((c) => c.name.toLowerCase() === lookup);
  if (matches.length > 1) return { kind: "ambiguous", count: matches.length };
  if (matches.length === 1) return { kind: "found", character: matches[0] };
  return { kind: "missing" };
}

/**
 * Resolve a character by id or display name, throwing on an ambiguous
 * name or a miss.
 */
export function resolveSessionCharacter(
  characters: Record<string, Character>,
  characterId: string
): Character {
  const match = matchSessionCharacter(characters, characterId);
  if (match.kind === "ambiguous") {
    throw new Error(
      `Ambiguous character name "${characterId}" matches ${match.count} characters; pass the character UUID instead.`
    );
  }
  if (match.kind === "missing") {
    throw new Error(`Character not found: ${characterId}`);
  }
  return match.character;
}
