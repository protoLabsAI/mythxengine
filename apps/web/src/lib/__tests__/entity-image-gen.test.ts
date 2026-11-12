/**
 * Unit tests for the entity-image-gen helper module.
 *
 * Covers the pure functions and per-type configuration:
 *   - isImageGeneratableType: which entity types support image generation
 *   - buildPrompt: prompt assembly per role with style prefix + entity
 *     details + role-specific suffix
 *   - First-sentence extraction from visualDescription/description
 *   - Subject phrasing per role ("portrait of X", "scene of Y", etc.)
 *
 * The actual generation flow (pixelgen fetch + media save) is exercised
 * by the route integration tests where the network call can be mocked.
 */

import { describe, it, expect } from "vitest";
import {
  createDatabase,
  initializeSchema,
  type WorldMediaManager,
} from "@mythxengine/storage";
import { ENTITY_TYPES, defaultImageRoleFor, type EntityType } from "../world-entities";
import {
  buildPrompt,
  generateEntityImage,
  isImageGeneratableType,
  SUPPORTED_ENTITY_IMAGE_TYPES,
} from "../entity-image-gen";

describe("isImageGeneratableType", () => {
  it("supports the 6 image-bearing entity types", () => {
    const expected: EntityType[] = [
      "archetypes",
      "npcs",
      "monsters",
      "locations",
      "items",
      "factions",
    ];
    for (const type of expected) {
      expect(isImageGeneratableType(type), `${type} should be supported`).toBe(true);
    }
  });

  it("returns false for entity types with no canonical art", () => {
    const unsupported: EntityType[] = ["encounters", "conditions", "situations", "arcs"];
    for (const type of unsupported) {
      expect(isImageGeneratableType(type), `${type} should NOT be supported`).toBe(false);
    }
  });

  it("agrees with the world-entities default-image-role mapping", () => {
    // Every type with a defaultImageRoleFor() should also be
    // image-generatable, and vice-versa. Drift between the two would
    // mean hydrated images for entities you can't generate, or
    // generation paths for entities the UI never displays.
    //
    // Verifies the cross-module consistency directly via the helper —
    // no inline allowlist that could drift from reality.
    for (const type of ENTITY_TYPES) {
      const supported = isImageGeneratableType(type);
      const hasDefaultRole = defaultImageRoleFor(type) !== undefined;
      expect(
        supported,
        `${type}: isImageGeneratableType=${supported} but defaultImageRoleFor=${hasDefaultRole}`
      ).toBe(hasDefaultRole);
    }
  });

  it("SUPPORTED_ENTITY_IMAGE_TYPES exposes the same set", () => {
    // Routes use this exported list in their 400 payload so clients see
    // a canonical "supported" array. Verify it matches the predicate.
    for (const type of ENTITY_TYPES) {
      const inList = SUPPORTED_ENTITY_IMAGE_TYPES.includes(type);
      expect(inList).toBe(isImageGeneratableType(type));
    }
  });
});

describe("buildPrompt", () => {
  const ARCHETYPE_CONFIG = {
    role: "portrait" as const,
    width: 768,
    height: 768,
    promptSuffix: "bust shot, detailed face, fantasy character",
  };

  const LOCATION_CONFIG = {
    role: "scene" as const,
    width: 1024,
    height: 640,
    promptSuffix: "environmental scene, wide composition, atmospheric",
  };

  const ITEM_CONFIG = {
    role: "icon" as const,
    width: 512,
    height: 512,
    promptSuffix: "item icon, isolated on plain dark background, top-down or 3/4 view",
  };

  it("assembles style prefix + role + name + appearance + suffix", () => {
    const prompt = buildPrompt(
      "watercolor fantasy",
      { name: "Captain Ravens", visualDescription: "a weathered sea captain with a peg leg" },
      ARCHETYPE_CONFIG
    );
    expect(prompt).toContain("16-bit pixel art, retro RPG style");
    expect(prompt).toContain("watercolor fantasy");
    expect(prompt).toContain("portrait of Captain Ravens");
    expect(prompt).toContain("a weathered sea captain with a peg leg");
    expect(prompt).toContain("bust shot, detailed face, fantasy character");
  });

  it("uses role-appropriate noun and subject phrasing", () => {
    const portrait = buildPrompt(undefined, { name: "X" }, ARCHETYPE_CONFIG);
    expect(portrait).toContain("portrait");
    expect(portrait).toContain("portrait of X");

    const scene = buildPrompt(undefined, { name: "The Harbor" }, LOCATION_CONFIG);
    expect(scene).toContain("scene of The Harbor");

    const icon = buildPrompt(undefined, { name: "Iron Key" }, ITEM_CONFIG);
    expect(icon).toContain("icon of Iron Key");
  });

  it("uses visualDescription when present, falls back to description", () => {
    const withVisual = buildPrompt(
      undefined,
      { name: "X", visualDescription: "tall and pale", description: "a quiet scholar" },
      ARCHETYPE_CONFIG
    );
    expect(withVisual).toContain("tall and pale");
    expect(withVisual).not.toContain("a quiet scholar");

    const onlyDescription = buildPrompt(
      undefined,
      { name: "X", description: "a quiet scholar with ink-stained hands" },
      ARCHETYPE_CONFIG
    );
    expect(onlyDescription).toContain("a quiet scholar with ink-stained hands");
  });

  it("trims appearance to the first sentence", () => {
    const prompt = buildPrompt(
      undefined,
      {
        name: "X",
        visualDescription: "Tall and gaunt. Wears black robes. Has piercing blue eyes.",
      },
      ARCHETYPE_CONFIG
    );
    // Only the first sentence ends up in the prompt.
    expect(prompt).toContain("Tall and gaunt");
    expect(prompt).not.toContain("Wears black robes");
    expect(prompt).not.toContain("piercing blue eyes");
  });

  it("omits style suffix when worldVisualStyle is missing", () => {
    const prompt = buildPrompt(undefined, { name: "X" }, ARCHETYPE_CONFIG);
    // Base style still present
    expect(prompt).toMatch(/16-bit pixel art/);
    // No trailing comma or empty segment artifacts from missing style
    expect(prompt).not.toMatch(/,\s*,/);
  });

  it("falls back to 'subject' when entity has no name", () => {
    const prompt = buildPrompt(undefined, {}, ARCHETYPE_CONFIG);
    expect(prompt).toContain("portrait of subject");
  });

  it("filters out empty segments so the prompt is comma-clean", () => {
    const prompt = buildPrompt(undefined, { name: "X" }, ARCHETYPE_CONFIG);
    // First sentence is empty (no description) — should NOT show as ", ,"
    expect(prompt).not.toMatch(/,\s*,/);
  });
});

describe("generateEntityImage", () => {
  it("reports malformed compiled world JSON as WORLD_MALFORMED, not a SyntaxError", async () => {
    const db = createDatabase(":memory:");
    initializeSchema(db);
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO world_packs (id, name, compiled, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("bad-world", "Bad World", "{not valid json", now, now);

    try {
      await expect(
        generateEntityImage({
          worldId: "bad-world",
          entityType: "npcs",
          entityId: "captain",
          db,
          // The parse fails before any media write can happen.
          worldMedia: {} as unknown as WorldMediaManager,
        })
      ).rejects.toMatchObject({
        name: "EntityImageGenError",
        status: 500,
        code: "WORLD_MALFORMED",
      });
    } finally {
      db.close();
    }
  });
});
