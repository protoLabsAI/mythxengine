import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEmptySession,
  type Character,
  type NPC,
  type SessionState,
  type ToolContext,
} from "@mythxengine/types";
import { GenerateItemArtInputSchema, generateItemArtTool } from "../generate-item-art.js";
import { GeneratePortraitInputSchema, generatePortraitTool } from "../generate-portrait.js";
import { GenerateSceneImageInputSchema, generateSceneImageTool } from "../generate-scene-image.js";

const PNG = Buffer.alloc(24);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(PNG);
PNG.write("IHDR", 12, "ascii");
PNG.writeUInt32BE(64, 16);
PNG.writeUInt32BE(64, 20);

function imageConfig() {
  return {
    imagesApi: null,
    pixelgenUrl: "http://pixelgen:7863",
    steps: 4,
    cfgScale: 1.5,
    pixelCleanup: true,
    upscaleFactor: 4,
  };
}

function makeContext(session: SessionState, worldPack: unknown = null) {
  const sessionSave = vi.fn(async () => {});
  const sessionMediaSave = vi.fn(async () => "saved");
  const sessionMediaList = vi.fn(
    async () => [] as Array<{ id: string; filename: string; role?: string }>
  );
  const worldMediaSave = vi.fn(async () => {});
  const worldMediaList = vi.fn(
    async () => [] as Array<{ id: string; filename: string; role?: string }>
  );
  const ctx = {
    sessions: { get: vi.fn(async () => session), save: sessionSave },
    worldPacks: { get: vi.fn(async () => worldPack) },
    sessionMedia: { save: sessionMediaSave, listByEntity: sessionMediaList },
    worldMedia: { save: worldMediaSave, listByEntity: worldMediaList },
    imageGen: imageConfig,
  } as unknown as ToolContext;
  return {
    ctx,
    sessionSave,
    sessionMediaSave,
    sessionMediaList,
    worldMediaSave,
    worldMediaList,
  };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(PNG, { headers: { "X-Seed": "11" } }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("canonical gameplay image identity", () => {
  it("builds a scene prompt from the compiled location without legacy generated content", async () => {
    const session = createEmptySession("scene-session", "Scene");
    session.worldPackId = "pack";
    const { ctx, worldMediaSave } = makeContext(session, {
      locations: {
        observatory: {
          name: "Stormglass Observatory",
          description: "A tower on the ridge.",
          visualDescription: "cracked crystal lenses above a lightning-lit brass dome",
          atmosphere: "electrified",
          features: ["rotating lens", "copper gantries"],
        },
      },
    });

    const out = await generateSceneImageTool.handler(
      GenerateSceneImageInputSchema.parse({
        sessionId: session.metadata.id,
        locationId: "observatory",
      }),
      ctx
    );

    expect(out.prompt).toContain("Stormglass Observatory");
    expect(out.prompt).toContain("cracked crystal lenses");
    expect(worldMediaSave).toHaveBeenCalledWith(
      "pack",
      expect.objectContaining({ entityType: "location", entityId: "observatory", role: "scene" }),
      expect.any(Buffer)
    );
  });

  it("builds item art from the compiled item without legacy generated content", async () => {
    const session = createEmptySession("item-session", "Item");
    session.worldPackId = "pack";
    const { ctx, worldMediaSave } = makeContext(session, {
      items: {
        compass: {
          name: "Ashen Compass",
          kind: "special",
          description: "A strange compass.",
          visualDescription: "a black iron compass with a coal-red needle",
        },
      },
    });

    const out = await generateItemArtTool.handler(
      GenerateItemArtInputSchema.parse({ sessionId: session.metadata.id, itemId: "compass" }),
      ctx
    );

    expect(out.entityName).toBe("Ashen Compass");
    expect(out.prompt).toContain("a black iron compass with a coal-red needle");
    expect(worldMediaSave).toHaveBeenCalledWith(
      "pack",
      expect.objectContaining({ entityType: "item", entityId: "compass", role: "icon" }),
      expect.any(Buffer)
    );
  });

  it("uses the compiled NPC as the world-scoped portrait subject", async () => {
    const session = createEmptySession("npc-session", "NPC");
    session.worldPackId = "pack";
    const { ctx, worldMediaSave, sessionMediaSave } = makeContext(session, {
      npcs: {
        keeper: {
          name: "Keeper Vey",
          description: "The keeper watches the gate.",
          visualDescription: "an elderly gatekeeper with silver braids and a scarlet coat",
          narrativeRole: "information",
        },
      },
    });

    const out = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({
        sessionId: session.metadata.id,
        npcId: "keeper",
        name: "Untrusted Caller Name",
      }),
      ctx
    );

    expect(out.entityName).toBe("Keeper Vey");
    expect(out.prompt).toContain("silver braids and a scarlet coat");
    expect(worldMediaSave).toHaveBeenCalledWith(
      "pack",
      expect.objectContaining({ entityType: "npc", entityId: "keeper", role: "portrait" }),
      expect.any(Buffer)
    );
    expect(sessionMediaSave).not.toHaveBeenCalled();
  });

  it("stores and writes back a runtime NPC portrait in the session", async () => {
    const session = createEmptySession("runtime-session", "Runtime NPC");
    session.worldPackId = "pack";
    session.npcs.guide = {
      id: "guide",
      name: "Mara Vale",
      description: "a trail guide in a weathered green cloak",
      narrativeRole: "ally",
      runtime: true,
    } as NPC;
    const { ctx, sessionSave, sessionMediaSave, worldMediaSave } = makeContext(session, {
      npcs: {
        guide: {
          name: "Wrong Pack Guide",
          description: "wrong",
          narrativeRole: "background",
        },
      },
    });

    const out = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({ sessionId: session.metadata.id, npcId: "guide" }),
      ctx
    );

    expect(out.entityType).toBe("npc");
    expect(out.prompt).toContain("Mara Vale");
    expect(sessionMediaSave).toHaveBeenCalledWith(
      session.metadata.id,
      expect.objectContaining({ entityType: "npc", entityId: "guide", role: "portrait" }),
      expect.any(Buffer)
    );
    expect(worldMediaSave).not.toHaveBeenCalled();
    expect(session.npcs.guide.images?.portrait?.url).toMatch(
      /^\/api\/media\/runtime-session\/portrait_/
    );
    expect(sessionSave).toHaveBeenCalledWith(session);
  });

  it("stores and writes back a player portrait as a session character", async () => {
    const session = createEmptySession("character-session", "Character");
    session.worldPackId = "pack";
    session.characters.hero = { id: "hero", name: "Iria North" } as Character;
    const { ctx, sessionSave, sessionMediaSave, worldMediaSave } = makeContext(session, {
      archetypes: { hero: { name: "Pack Archetype" } },
    });

    const out = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({
        sessionId: session.metadata.id,
        characterId: "hero",
        description: "a young navigator with amber goggles",
      }),
      ctx
    );

    expect(out.entityType).toBe("character");
    expect(out.entityName).toBe("Iria North");
    expect(out.prompt).toContain("amber goggles");
    expect(sessionMediaSave).toHaveBeenCalledWith(
      session.metadata.id,
      expect.objectContaining({ entityType: "character", entityId: "hero", role: "portrait" }),
      expect.any(Buffer)
    );
    expect(worldMediaSave).not.toHaveBeenCalled();
    expect(session.characters.hero.images?.portrait?.url).toMatch(
      /^\/api\/media\/character-session\/portrait_/
    );
    expect(sessionSave).toHaveBeenCalledWith(session);
  });

  it("keeps the same character ID cached independently in two sessions", async () => {
    const first = createEmptySession("session-one", "One");
    const second = createEmptySession("session-two", "Two");
    first.characters.hero = { id: "hero", name: "First Hero" } as Character;
    second.characters.hero = { id: "hero", name: "Second Hero" } as Character;
    const one = makeContext(first);
    const two = makeContext(second);
    one.sessionMediaList.mockResolvedValue([{ id: "one", filename: "one.png", role: "portrait" }]);
    two.sessionMediaList.mockResolvedValue([{ id: "two", filename: "two.png", role: "portrait" }]);

    const firstOut = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({ sessionId: first.metadata.id, characterId: "hero" }),
      one.ctx
    );
    const secondOut = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({ sessionId: second.metadata.id, characterId: "hero" }),
      two.ctx
    );

    expect(one.sessionMediaList).toHaveBeenCalledWith("session-one", "character", "hero");
    expect(two.sessionMediaList).toHaveBeenCalledWith("session-two", "character", "hero");
    expect(firstOut.imageUrl).toBe("/api/media/session-one/one.png");
    expect(secondOut.imageUrl).toBe("/api/media/session-two/two.png");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps an inline runtime portrait when the session manifest cannot be read", async () => {
    const session = createEmptySession("runtime-fallback", "Runtime fallback");
    session.npcs.guide = {
      id: "guide",
      name: "Mara Vale",
      runtime: true,
      images: { portrait: { url: "/api/media/runtime-fallback/known.png" } },
    } as NPC;
    const { ctx, sessionMediaList } = makeContext(session);
    sessionMediaList.mockRejectedValue(new Error("manifest unavailable"));

    const out = await generatePortraitTool.handler(
      GeneratePortraitInputSchema.parse({
        sessionId: session.metadata.id,
        npcId: "guide",
      }),
      ctx
    );

    expect(out.imageUrl).toBe("/api/media/runtime-fallback/known.png");
    expect(fetch).not.toHaveBeenCalled();
  });
});
