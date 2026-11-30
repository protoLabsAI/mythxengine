import { describe, expect, it } from "vitest";
import { ArchetypesResponseSchema } from "../archetype-schema";

const archetype = {
  id: "rogue",
  name: "Rogue",
  tagline: "Quick hands",
  description: "A sneak.",
  playstyle: "stealth",
  starting: { abilities: { STR: 0, DEX: 2, WIS: 1 }, hp: 6, maxHp: 6 },
  startingItems: ["dagger"],
  features: [{ id: "sneak", name: "Sneak", description: "Moves unseen." }],
};

describe("ArchetypesResponseSchema", () => {
  it("accepts an archetype with or without imageUrl and keeps the url", () => {
    const result = ArchetypesResponseSchema.parse({
      archetypes: [archetype, { ...archetype, id: "b", imageUrl: "/img/b.png" }],
    });
    expect(result.archetypes[0].imageUrl).toBeUndefined();
    expect(result.archetypes[1].imageUrl).toBe("/img/b.png");
  });

  it("accepts a world's own non-default ability record, in order", () => {
    const abilities = { STR: 48, SPD: 30, INT: 55, CMB: 40, SAN: 60, FEAR: 25, BODY: 50 };
    const result = ArchetypesResponseSchema.parse({
      archetypes: [{ ...archetype, starting: { ...archetype.starting, abilities } }],
    });
    expect(result.archetypes[0].starting.abilities).toEqual(abilities);
    expect(Object.keys(result.archetypes[0].starting.abilities)).toEqual(Object.keys(abilities));
  });

  it("rejects a non-integer ability score", () => {
    const result = ArchetypesResponseSchema.safeParse({
      archetypes: [{ ...archetype, starting: { ...archetype.starting, abilities: { STR: 1.5 } } }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-string imageUrl", () => {
    const result = ArchetypesResponseSchema.safeParse({
      archetypes: [{ ...archetype, imageUrl: 42 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an archetype missing a required field", () => {
    const { tagline: _tagline, ...missing } = archetype;
    expect(ArchetypesResponseSchema.safeParse({ archetypes: [missing] }).success).toBe(false);
  });
});
