/**
 * The zod-4 migration (#876 F2) rewrote every one-argument `z.record(V)` in
 * `@mythxengine/worlds` to the two-argument `z.record(z.string(), V)` form.
 * Under zod 4 a one-argument record silently collapses its value type to
 * `unknown`, so a record that should reject a wrong-typed value would quietly
 * accept it. These tests lock the value schema in place: each refactored
 * record must still reject a value of the wrong type (a collapsed `unknown`
 * record would accept the garbage and fail the test). They run on zod 3.25,
 * where both forms behave identically, and would catch a regression to the
 * one-argument form the moment the repo moves to zod 4.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  WorldNPCSchema,
  WorldFactionSchema,
  WorldSituationSchema,
  WorldArcSchema,
  WorldContentPackSchema,
  ExpandedMonsterSchema,
} from "@mythxengine/worlds";

const PACKS_DIR = join(__dirname, "..", "..", "bundled-packs", "packs");

type Pack = {
  npcs: Record<string, Record<string, unknown>>;
  factions: Record<string, Record<string, unknown>>;
  situations: Record<string, Record<string, unknown>>;
  arcs: Record<string, Record<string, unknown>>;
  monsters: Record<string, Record<string, unknown>>;
  conditions: Record<string, unknown>;
  locations: Record<string, unknown>;
} & Record<string, unknown>;

/** Fresh deep clone so one test's mutation can't leak into another. */
function loadPack(): Pack {
  return JSON.parse(
    readFileSync(join(PACKS_DIR, "port-miriam.world.json"), "utf8")
  ) as Pack;
}

function firstWith(
  map: Record<string, Record<string, unknown>>,
  key: string
): [string, Record<string, unknown>] {
  const entry = Object.entries(map).find(([, v]) => {
    const value = v[key];
    return value != null && typeof value === "object" && Object.keys(value).length > 0;
  });
  if (!entry) throw new Error(`no entity with a populated "${key}" in the fixture`);
  return entry;
}

describe("worlds record schemas keep their value type (zod-4 F2)", () => {
  it("WorldNPCSchema.relationships stays Record<string, string>", () => {
    const [, npc] = firstWith(loadPack().npcs, "relationships");
    expect(WorldNPCSchema.safeParse(npc).success).toBe(true);

    // A non-string value must be rejected; a collapsed `unknown` would accept it.
    const key = Object.keys(npc.relationships as Record<string, unknown>)[0];
    const broken = { ...npc, relationships: { [key]: 123 } };
    expect(WorldNPCSchema.safeParse(broken).success).toBe(false);
  });

  it("WorldFactionSchema.relationships stays Record<string, {attitude, reason}>", () => {
    const [, faction] = firstWith(loadPack().factions, "relationships");
    expect(WorldFactionSchema.safeParse(faction).success).toBe(true);

    const key = Object.keys(faction.relationships as Record<string, unknown>)[0];
    const broken = { ...faction, relationships: { [key]: "not-an-object" } };
    expect(WorldFactionSchema.safeParse(broken).success).toBe(false);
  });

  it("WorldSituationSchema.locations.details stays Record<string, string>", () => {
    const [, situation] = Object.entries(loadPack().situations)[0];
    const locations = situation.locations as Record<string, unknown>;

    const ok = {
      ...situation,
      locations: { ...locations, details: { "location:x": "a note" } },
    };
    expect(WorldSituationSchema.safeParse(ok).success).toBe(true);

    const broken = {
      ...situation,
      locations: { ...locations, details: { "location:x": 123 } },
    };
    expect(WorldSituationSchema.safeParse(broken).success).toBe(false);
  });

  it("WorldArcSchema.structure.layers stays Record<string, number>", () => {
    const [, arc] = Object.entries(loadPack().arcs)[0];
    const structure = arc.structure as Record<string, unknown>;

    const ok = { ...arc, structure: { ...structure, layers: { "situation:x": 1 } } };
    expect(WorldArcSchema.safeParse(ok).success).toBe(true);

    const broken = {
      ...arc,
      structure: { ...structure, layers: { "situation:x": "not-a-number" } },
    };
    expect(WorldArcSchema.safeParse(broken).success).toBe(false);
  });

  it("ExpandedMonsterSchema.variants[].modifications stays a record", () => {
    const [, monster] = Object.entries(loadPack().monsters)[0];

    const ok = {
      ...monster,
      variants: [{ name: "Elite", description: "tougher", modifications: { hp: 20, note: "x" } }],
    };
    expect(ExpandedMonsterSchema.safeParse(ok).success).toBe(true);

    // The value type is `unknown` by design, but the container is still a record:
    // a non-object `modifications` must be rejected.
    const broken = {
      ...monster,
      variants: [{ name: "Elite", description: "tougher", modifications: "not-a-record" }],
    };
    expect(ExpandedMonsterSchema.safeParse(broken).success).toBe(false);
  });

  describe("WorldContentPackSchema entity maps enforce their value schema", () => {
    it("accepts the clean bundled pack", () => {
      expect(WorldContentPackSchema.safeParse(loadPack()).success).toBe(true);
    });

    // Only maps the ability super-refinement does not walk, so the injected
    // garbage is caught by the record's value schema rather than crashing the
    // refinement: conditions, locations, factions, arcs.
    for (const map of ["conditions", "locations", "factions", "arcs"] as const) {
      it(`rejects a non-object value under "${map}"`, () => {
        const pack = loadPack();
        (pack[map] as Record<string, unknown>)["__garbage__"] = 42;
        const result = WorldContentPackSchema.safeParse(pack);
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues.some((i) => i.path[0] === map)).toBe(true);
        }
      });
    }
  });
});
