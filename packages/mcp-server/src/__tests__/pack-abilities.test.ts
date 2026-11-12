/**
 * World packs are checked against their own ability set (#780): every
 * ability reference must be one the pack's rules define, and every ability
 * record must cover the whole set within range.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  TableEntrySchema,
  WorldContentPackSchema,
  WorldRulesConfigSchema,
} from "@mythxengine/worlds";
import { resolveRules } from "@mythxengine/types";

const PACKS_DIR = join(__dirname, "..", "..", "bundled-packs", "packs");

function loadPack(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(PACKS_DIR, file), "utf8")) as Record<string, unknown>;
}

type Scores = Record<string, number>;
type Pack = {
  archetypes: Record<string, { starting: { abilities: Scores } }>;
  monsters: Record<string, { abilities?: Scores; attacks: { ability: string }[] }>;
  npcs: Record<string, { combatStats?: { abilities: Scores } }>;
  rules?: unknown;
};

/** Every ability record in the pack, for bulk edits. */
function abilityRecords(pack: Pack): Scores[] {
  return [
    ...Object.values(pack.archetypes).map((a) => a.starting.abilities),
    ...Object.values(pack.monsters).flatMap((m) => (m.abilities ? [m.abilities] : [])),
    ...Object.values(pack.npcs).flatMap((n) => (n.combatStats ? [n.combatStats.abilities] : [])),
  ];
}

function issuePaths(pack: unknown): string[] {
  const result = WorldContentPackSchema.safeParse(pack);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
}

describe("rules through the pack schema", () => {
  it("keeps ability categories and usage flags", () => {
    const rules = WorldRulesConfigSchema.parse({
      abilities: {
        replace: [
          {
            id: "SAN",
            name: "Sanity",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
            category: "save",
          },
          {
            id: "INT",
            name: "Intellect",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
            usage: { defaultTest: true },
          },
        ],
      },
    });
    expect(rules.abilities?.replace?.[0].category).toBe("save");
    expect(resolveRules(rules).defaultTestAbility).toBe("INT");
  });

  it("rejects a table entry whose range is inverted", () => {
    const entry = { range: [5, 2], description: "You black out" };
    expect(TableEntrySchema.safeParse(entry).success).toBe(false);
    expect(TableEntrySchema.safeParse({ ...entry, range: [2, 5] }).success).toBe(true);
  });
});

describe("world pack ability checks", () => {
  it("accepts every bundled pack under the default ability set", () => {
    const files = readdirSync(PACKS_DIR).filter((f) => f.endsWith(".world.json"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(issuePaths(loadPack(file)), file).toEqual([]);
    }
  });

  it("rejects a score outside its ability's range", () => {
    const pack = loadPack("port-miriam.world.json") as unknown as Pack;
    const [id, archetype] = Object.entries(pack.archetypes)[0];
    archetype.starting.abilities.STR = 99;
    expect(issuePaths(pack)).toContain(
      `archetypes.${id}.starting.abilities.STR: STR 99 is outside -5..5`
    );
  });

  it("requires every record to cover an ability the world adds", () => {
    const pack = loadPack("port-miriam.world.json") as unknown as Pack;
    pack.rules = {
      abilities: {
        add: [
          {
            id: "SAN",
            name: "Sanity",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
            category: "save",
          },
        ],
      },
    };
    const [id] = Object.keys(pack.archetypes);
    expect(issuePaths(pack)).toContain(`archetypes.${id}.starting.abilities: Missing SAN score`);

    for (const scores of abilityRecords(pack)) scores.SAN = 40;
    expect(issuePaths(pack)).toEqual([]);
  });

  it("rejects references to abilities a replaced set doesn't have", () => {
    const pack = loadPack("port-miriam.world.json") as unknown as Pack;
    pack.rules = {
      abilities: {
        replace: [
          {
            id: "GRIT",
            name: "Grit",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    };
    const issues = issuePaths(pack);
    const [monsterId, monster] = Object.entries(pack.monsters)[0];
    expect(issues).toContain(
      `monsters.${monsterId}.attacks.0.ability: Unknown ability "${monster.attacks[0].ability}". This world's abilities are: GRIT.`
    );
  });

  it("surfaces rules that refer to abilities the world lacks", () => {
    const pack = loadPack("port-miriam.world.json") as unknown as Pack;
    pack.rules = { mechanics: { defense: { base: 10, ability: "SPD" } } };
    expect(issuePaths(pack)).toContain(
      "rules: mechanics.defense.ability refers to unknown ability SPD"
    );
  });
});
