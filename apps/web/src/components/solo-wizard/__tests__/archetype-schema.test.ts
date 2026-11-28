import { describe, expect, it } from "vitest";
import { ArchetypesResponseSchema } from "../archetype-schema";

const archetype = {
  id: "rogue",
  name: "Rogue",
  tagline: "Quick hands",
  description: "A sneak.",
  playstyle: "stealth",
  starting: { abilities: { STR: 0, AGI: 2, WIT: 1, CON: 0 }, hp: 6, maxHp: 6 },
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
