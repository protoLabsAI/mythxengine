/**
 * resolveSessionCharacter — the id-or-display-name lookup shared by
 * roll_test and roll_custom_test.
 */

import { describe, it, expect } from "vitest";
import type { Character } from "@mythxengine/types";
import { matchSessionCharacter, resolveSessionCharacter } from "../shared/resolve-character.js";

function character(id: string, name: string): Character {
  return {
    id,
    name,
    archetypeId: "test-archetype",
    hp: { current: 10, max: 10 },
    abilities: { STR: 0 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
  };
}

function roster(...chars: Character[]): Record<string, Character> {
  return Object.fromEntries(chars.map((c) => [c.id, c]));
}

describe("resolveSessionCharacter", () => {
  const characters = roster(character("rook-1", "Jack Rourke"), character("mara-2", "Mara"));

  it("resolves an exact id", () => {
    expect(resolveSessionCharacter(characters, "rook-1").id).toBe("rook-1");
  });

  it("prefers an exact id over a name match", () => {
    // A character whose id equals another character's display name
    const chars = roster(character("Mara", "Someone Else"), character("mara-2", "Mara"));
    expect(resolveSessionCharacter(chars, "Mara").name).toBe("Someone Else");
  });

  it("resolves a display name case-insensitively, ignoring surrounding space", () => {
    expect(resolveSessionCharacter(characters, "jack rourke").id).toBe("rook-1");
    expect(resolveSessionCharacter(characters, "  JACK ROURKE ").id).toBe("rook-1");
  });

  it("throws on an ambiguous name rather than picking one", () => {
    const chars = roster(character("a", "Twin"), character("b", "twin"));
    expect(() => resolveSessionCharacter(chars, "TWIN")).toThrow(
      'Ambiguous character name "TWIN" matches 2 characters; pass the character UUID instead.'
    );
  });

  it("throws on an unknown id or name", () => {
    expect(() => resolveSessionCharacter(characters, "nobody")).toThrow(
      "Character not found: nobody"
    );
    expect(() => resolveSessionCharacter({}, "rook-1")).toThrow("Character not found: rook-1");
  });

  it.each(["__proto__", "constructor", "toString", "hasOwnProperty"])(
    "never resolves the prototype key %s",
    (key) => {
      expect(matchSessionCharacter(characters, key)).toEqual({ kind: "missing" });
      expect(() => resolveSessionCharacter(characters, key)).toThrow(`Character not found: ${key}`);
    }
  );
});

describe("matchSessionCharacter", () => {
  it("reports the ambiguous count without throwing", () => {
    const chars = roster(character("a", "Twin"), character("b", "Twin"), character("c", "twin"));
    expect(matchSessionCharacter(chars, "twin")).toEqual({ kind: "ambiguous", count: 3 });
  });
});
