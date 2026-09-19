/**
 * Unit tests for the world-entities helper module.
 *
 * These cover the pure functions every entity API route shares:
 * - type-guard for the entity-type query param
 * - plural↔singular mapping (used by image hydration)
 * - default image roles per type
 * - canonical 400 payload shape
 * - schema validation against the canonical Zod schemas
 * - slug generation for entity ids
 *
 * If any of these regress, the API contract for the world-pack CRUD
 * surface breaks. Keep them fast and dependency-free.
 */

import { describe, it, expect } from "vitest";
import {
  ENTITY_TYPES,
  isEntityType,
  singularOf,
  defaultImageRoleFor,
  invalidTypeError,
  validateEntity,
  slugify,
  findReferencesTo,
} from "../world-entities";

describe("isEntityType", () => {
  it("accepts every entry in ENTITY_TYPES", () => {
    for (const t of ENTITY_TYPES) {
      expect(isEntityType(t), `expected ${t} to be a valid entity type`).toBe(true);
    }
  });

  it("rejects unknown strings", () => {
    expect(isEntityType("widgets")).toBe(false);
    expect(isEntityType("ARCHETYPES")).toBe(false); // case-sensitive
    expect(isEntityType("")).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(isEntityType(null)).toBe(false);
    expect(isEntityType(undefined)).toBe(false);
    expect(isEntityType(0)).toBe(false);
    expect(isEntityType({})).toBe(false);
    expect(isEntityType(["archetypes"])).toBe(false);
  });

  it("narrows the type correctly", () => {
    const v: unknown = "monsters";
    if (isEntityType(v)) {
      // type-level assertion — must compile, no runtime check
      const t: (typeof ENTITY_TYPES)[number] = v;
      expect(t).toBe("monsters");
    }
  });
});

describe("singularOf", () => {
  it("strips trailing s for the standard plurals", () => {
    expect(singularOf("archetypes")).toBe("archetype");
    expect(singularOf("locations")).toBe("location");
    expect(singularOf("npcs")).toBe("npc");
    expect(singularOf("monsters")).toBe("monster");
    expect(singularOf("items")).toBe("item");
    expect(singularOf("encounters")).toBe("encounter");
    expect(singularOf("conditions")).toBe("condition");
    expect(singularOf("factions")).toBe("faction");
    expect(singularOf("situations")).toBe("situation");
    expect(singularOf("arcs")).toBe("arc");
  });

  it("matches the entity types WorldMediaManager expects in its manifest", () => {
    // The media manifest stores {entityType: "archetype"|"location"|...} —
    // singular form. If we ever change either side, hydration silently
    // returns no matches. Lock the contract here.
    const expected = [
      "archetype",
      "location",
      "npc",
      "monster",
      "item",
      "encounter",
      "condition",
      "faction",
      "situation",
      "arc",
    ];
    expect(ENTITY_TYPES.map(singularOf)).toEqual(expected);
  });
});

describe("defaultImageRoleFor", () => {
  it("returns the canonical role for image-bearing types", () => {
    expect(defaultImageRoleFor("archetypes")).toBe("portrait");
    expect(defaultImageRoleFor("npcs")).toBe("portrait");
    expect(defaultImageRoleFor("monsters")).toBe("portrait");
    expect(defaultImageRoleFor("locations")).toBe("scene");
    expect(defaultImageRoleFor("items")).toBe("icon");
    expect(defaultImageRoleFor("factions")).toBe("banner");
  });

  it("returns undefined for types that don't have canonical art", () => {
    expect(defaultImageRoleFor("encounters")).toBeUndefined();
    expect(defaultImageRoleFor("conditions")).toBeUndefined();
    expect(defaultImageRoleFor("situations")).toBeUndefined();
    expect(defaultImageRoleFor("arcs")).toBeUndefined();
  });
});

describe("invalidTypeError", () => {
  it("includes the full list of valid types in the message", () => {
    const err = invalidTypeError("widgets");
    expect(err.error).toContain("Invalid or missing type");
    for (const t of ENTITY_TYPES) {
      expect(err.error).toContain(t);
    }
  });

  it("echoes the received string when given a string", () => {
    expect(invalidTypeError("widgets").received).toBe("widgets");
    expect(invalidTypeError("").received).toBe("");
  });

  it("returns null `received` for non-strings", () => {
    expect(invalidTypeError(null).received).toBeNull();
    expect(invalidTypeError(undefined).received).toBeNull();
    expect(invalidTypeError(42).received).toBeNull();
  });
});

describe("validateEntity", () => {
  it("accepts a valid minimal archetype", () => {
    const archetype = {
      id: "warrior",
      name: "Warrior",
      tagline: "A hardened fighter",
      description: "Strong and tough.",
      starting: {
        abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 },
        hp: 10,
        maxHp: 10,
      },
      startingItems: ["sword"],
      features: [{ id: "f1", name: "Cleave", description: "Hits adjacent foes." }],
      playstyle: "Frontline melee.",
      background: "Veteran of the wars.",
      flavor: "Battle-scarred.",
    };
    const result = validateEntity("archetypes", archetype);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("rejects an archetype with the wrong type for hp", () => {
    const archetype = {
      id: "warrior",
      name: "Warrior",
      tagline: "x",
      description: "x",
      starting: {
        abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
        hp: "lots", // ← bad
        maxHp: 10,
      },
      startingItems: [],
      features: [],
      playstyle: "x",
      background: "x",
      flavor: "x",
    };
    const result = validateEntity("archetypes", archetype);
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.path === "starting.hp")).toBe(true);
  });

  it("reports field-level paths for nested errors", () => {
    const result = validateEntity("archetypes", {
      id: "x",
      name: "x",
      tagline: "x",
      description: "x",
      starting: { abilities: { STR: 99 }, hp: 1, maxHp: 1 }, // STR out of range
      startingItems: [],
      features: [],
      playstyle: "x",
      background: "x",
      flavor: "x",
    });
    expect(result.ok).toBe(false);
    // Path should pinpoint the offending field
    expect(result.issues.some((i) => i.path.startsWith("starting.abilities"))).toBe(true);
  });

  it("checks abilities against the world's own rules", () => {
    const archetype = (abilities: Record<string, number>) => ({
      id: "x",
      name: "x",
      tagline: "x",
      description: "x",
      starting: { abilities, hp: 1, maxHp: 1 },
      startingItems: [],
      features: [],
      playstyle: "x",
      background: "x",
      flavor: "x",
    });
    const withSanity = {
      abilities: {
        add: [
          {
            id: "SAN",
            name: "Sanity",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    };
    const core = { STR: 1, AGI: 0, WIT: 2, CON: 1 };

    expect(validateEntity("archetypes", archetype(core)).ok).toBe(true);
    const missing = validateEntity("archetypes", archetype(core), withSanity);
    expect(missing.ok).toBe(false);
    expect(missing.issues).toContainEqual({
      path: "starting.abilities",
      message: "Missing SAN score",
    });
    expect(validateEntity("archetypes", archetype({ ...core, SAN: 55 }), withSanity).ok).toBe(true);

    const noStrength = {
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
    const unknown = validateEntity("archetypes", archetype(core), noStrength);
    expect(unknown.issues.some((i) => i.message.startsWith('Unknown ability "STR"'))).toBe(true);
  });

  it("rejects entirely-wrong shape", () => {
    expect(validateEntity("monsters", null).ok).toBe(false);
    expect(validateEntity("monsters", "not an object").ok).toBe(false);
    expect(validateEntity("monsters", []).ok).toBe(false);
    expect(validateEntity("monsters", {}).ok).toBe(false);
  });
});

describe("slugify", () => {
  it("lowercases and hyphenates spaces", () => {
    expect(slugify("Captain Ravens")).toBe("captain-ravens");
    expect(slugify("The 7th Door")).toBe("the-7th-door");
  });

  it("collapses runs of non-alphanumerics", () => {
    expect(slugify("Foo  --  Bar")).toBe("foo-bar");
    expect(slugify("Foo!!!Bar???")).toBe("foo-bar");
  });

  it("strips leading and trailing hyphens", () => {
    expect(slugify("---hello---")).toBe("hello");
    expect(slugify("  hello  ")).toBe("hello");
  });

  it("preserves digits", () => {
    expect(slugify("Sector 7G")).toBe("sector-7g");
  });

  it("returns empty string for input with no alphanumerics", () => {
    expect(slugify("★★★")).toBe("");
    expect(slugify("   ")).toBe("");
    expect(slugify("---")).toBe("");
  });

  it("strips diacritics", () => {
    expect(slugify("Renée")).toBe("renee");
    expect(slugify("Crème Brûlée")).toBe("creme-brulee");
  });

  it("strips combining marks beyond the Latin block (Hebrew niqqud, Arabic harakat, etc.)", () => {
    // Hebrew "shalom" with niqqud (vowel points) — combining marks in
    // U+05B0-05BC, well outside U+0300-036F. The narrow regex used to
    // leave the marks behind, then the [^a-z0-9]+ → "-" pass replaced
    // them with hyphens, producing garbled slugs. \p{M}/gu catches them.
    expect(slugify("שָׁלוֹם")).toBe("");

    // Mixed Latin + extended marks normalize cleanly.
    expect(slugify("Pokémon Café")).toBe("pokemon-cafe");
  });

  it("caps length at 64 characters", () => {
    const long = "a".repeat(200);
    expect(slugify(long).length).toBe(64);
  });
});

describe("findReferencesTo", () => {
  it("finds a reference in a top-level string field", () => {
    const compiled = {
      npcs: {
        "captain-ravens": {
          id: "captain-ravens",
          name: "Captain Ravens",
          background: "harbor-district", // ← refs a location
        },
      },
    };
    const refs = findReferencesTo(compiled, "harbor-district");
    expect(refs).toEqual([{ refType: "npcs", refId: "captain-ravens", paths: ["background"] }]);
  });

  it("finds references in array elements", () => {
    const compiled = {
      locations: {
        "harbor-district": {
          id: "harbor-district",
          npcs: ["captain-ravens", "the-old-man"],
        },
      },
    };
    const refs = findReferencesTo(compiled, "the-old-man");
    expect(refs).toHaveLength(1);
    expect(refs[0].refType).toBe("locations");
    expect(refs[0].refId).toBe("harbor-district");
    expect(refs[0].paths).toEqual(["npcs[1]"]);
  });

  it("finds references in nested objects (situation actors)", () => {
    const compiled = {
      situations: {
        "harbor-fire": {
          id: "harbor-fire",
          actors: [
            { entityId: "captain-ravens", agenda: "save the docks" },
            { entityId: "the-arsonist", agenda: "burn it down" },
          ],
        },
      },
    };
    const refs = findReferencesTo(compiled, "captain-ravens");
    expect(refs[0].paths).toEqual(["actors[0].entityId"]);
  });

  it("collects multiple paths within a single referencing entity", () => {
    const compiled = {
      arcs: {
        "harbor-arc": {
          id: "harbor-arc",
          entryPoints: ["harbor-fire", "missing-shipment"],
          climax: "harbor-fire", // same target referenced twice
        },
      },
    };
    const refs = findReferencesTo(compiled, "harbor-fire");
    expect(refs).toHaveLength(1);
    expect(refs[0].paths).toEqual(["entryPoints[0]", "climax"]);
  });

  it("returns refs from multiple entities and types", () => {
    const compiled = {
      locations: {
        "harbor-district": { npcs: ["captain-ravens"] },
        shipyard: { npcs: ["captain-ravens", "first-mate"] },
      },
      situations: {
        "harbor-fire": { actors: [{ entityId: "captain-ravens" }] },
      },
    };
    const refs = findReferencesTo(compiled, "captain-ravens");
    const ids = refs.map((r) => `${r.refType}/${r.refId}`).sort();
    expect(ids).toEqual([
      "locations/harbor-district",
      "locations/shipyard",
      "situations/harbor-fire",
    ]);
  });

  it("skips self-references inside the entity's own bucket", () => {
    // The entity at id "captain-ravens" mentioning its own id in a field
    // is a data oddity but not a real inbound reference.
    const compiled = {
      npcs: {
        "captain-ravens": {
          id: "captain-ravens",
          name: "Captain Ravens",
        },
      },
    };
    const refs = findReferencesTo(compiled, "captain-ravens");
    expect(refs).toEqual([]);
  });

  it("does substring-free matching (prose mentions don't match slug ids)", () => {
    // A description that mentions the human-readable name shouldn't
    // count as a reference to the slug id.
    const compiled = {
      npcs: {
        "first-mate": {
          id: "first-mate",
          background: "Sailed under Captain Ravens for years.", // human name, not slug
        },
      },
    };
    const refs = findReferencesTo({ ...compiled }, "captain-ravens");
    expect(refs).toEqual([]);
  });

  it("returns empty for an empty pack or unknown target", () => {
    expect(findReferencesTo({}, "anything")).toEqual([]);
    expect(findReferencesTo({ npcs: {} }, "")).toEqual([]);
  });

  it("ignores non-object buckets defensively", () => {
    // A malformed compiled pack with a string where a bucket should be
    // shouldn't crash the scanner — it just skips that type.
    const compiled = {
      npcs: "not an object",
      locations: { h: { npcs: ["target"] } },
    };
    const refs = findReferencesTo(compiled as Record<string, unknown>, "target");
    expect(refs).toHaveLength(1);
    expect(refs[0].refType).toBe("locations");
  });
});
