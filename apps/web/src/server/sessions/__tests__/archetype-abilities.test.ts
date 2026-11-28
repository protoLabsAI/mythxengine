/**
 * A new character's abilities come from its world's rules (#1245), not
 * the default STR/AGI/WIT/CON set.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createEmptySession,
  type AbilityDefinition,
  type WorldRulesConfig,
} from "@mythxengine/types";
import type { Database } from "@mythxengine/storage";

vi.mock("@mythxengine/storage", () => ({
  getWorldCompiled: vi.fn(() => null),
}));

import { getWorldCompiled } from "@mythxengine/storage";
import { buildCharacterAbilities } from "../archetype-abilities";
import { addSessionCharacter } from "../character";

const percentile = (id: string, name: string, category: "stat" | "save"): AbilityDefinition => ({
  id,
  name,
  description: `${name} (0–100)`,
  minValue: 0,
  maxValue: 100,
  defaultValue: 30,
  category,
});

// Mirrors cold-salvage's rules.abilities (bundled-packs/packs/cold-salvage.world.json).
const coldSalvageRules: WorldRulesConfig = {
  abilities: {
    replace: [
      percentile("STR", "Strength", "stat"),
      percentile("SPD", "Speed", "stat"),
      percentile("INT", "Intellect", "stat"),
      percentile("CMB", "Combat", "stat"),
      percentile("SAN", "Sanity", "save"),
      percentile("FEAR", "Fear", "save"),
      percentile("BODY", "Body", "save"),
    ],
  },
};

const hauler = { STR: 48, SPD: 32, INT: 25, CMB: 32, SAN: 25, FEAR: 32, BODY: 45 };

describe("buildCharacterAbilities", () => {
  it("keeps every ability a cold-salvage Hauler starts with", () => {
    expect(buildCharacterAbilities(hauler, coldSalvageRules)).toEqual(hauler);
  });

  it("returns the world's abilities in the world's order", () => {
    expect(Object.keys(buildCharacterAbilities(hauler, coldSalvageRules))).toEqual([
      "STR",
      "SPD",
      "INT",
      "CMB",
      "SAN",
      "FEAR",
      "BODY",
    ]);
  });

  it("gives a missing ability its definition's defaultValue", () => {
    const { BODY: _body, ...withoutBody } = hauler;
    expect(buildCharacterAbilities(withoutBody, coldSalvageRules)).toEqual({ ...hauler, BODY: 30 });
  });

  it("drops an archetype key the world does not define", () => {
    const result = buildCharacterAbilities({ ...hauler, WIT: 3 }, coldSalvageRules);
    expect(result).toEqual(hauler);
    expect(result).not.toHaveProperty("WIT");
  });

  it("gives the default ability set when the world has no rules", () => {
    expect(buildCharacterAbilities({ STR: 2, WIT: 1 }, undefined)).toEqual({
      STR: 2,
      AGI: 0,
      WIT: 1,
      CON: 0,
    });
    expect(buildCharacterAbilities(undefined, undefined)).toEqual({
      STR: 0,
      AGI: 0,
      WIT: 0,
      CON: 0,
    });
  });
});

describe("addSessionCharacter", () => {
  const db = {} as Database;

  beforeEach(() => {
    vi.mocked(getWorldCompiled).mockReset();
  });

  it("stores the world's abilities for a character in a custom-ability world", () => {
    vi.mocked(getWorldCompiled).mockReturnValue(
      JSON.stringify({
        rules: coldSalvageRules,
        archetypes: { hauler: { starting: { abilities: hauler, hp: 12, maxHp: 12 } } },
      })
    );
    const session = { ...createEmptySession("s-1", "Cold run"), worldPackId: "cold-salvage" };

    const updated = addSessionCharacter(db, session, {
      characterId: "7f8b2c1e-4d3a-4b5c-9e6f-1a2b3c4d5e6f",
      name: "Roy",
      archetypeId: "hauler",
      isPlayer: true,
    });

    expect(getWorldCompiled).toHaveBeenCalledWith(db, "cold-salvage");
    expect(updated.characters?.["7f8b2c1e-4d3a-4b5c-9e6f-1a2b3c4d5e6f"]?.abilities).toEqual(hauler);
  });
});
