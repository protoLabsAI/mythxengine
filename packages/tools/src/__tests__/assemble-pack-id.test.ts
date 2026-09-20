/**
 * assemble_world_pack pack-id tests (#794)
 *
 * The pack id comes from the world seed, a slug the model writes, so two
 * worlds can share it. Verifies:
 *   - A first assembly saves under the seed id
 *   - A second world with the same seed id gets a suffixed id and leaves
 *     the first world untouched; the result and the pack's meta report it
 *   - Re-assembling a session replaces that session's own pack in place,
 *     but only while it is exactly what the session saved: an edited pack,
 *     or an id reused by another world after a delete, is left alone
 */

import { describe, it, expect, vi } from "vitest";
import type { IEventBus, IWorldPackManager, SessionState, ToolContext } from "@mythxengine/types";
import { createEmptyGenerationSession, createEmptySession } from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { assembleWorldPackTool } from "../generation/assemble.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

interface StoredPack {
  meta: { id: string; name: string };
}

/**
 * Map-backed world-pack store with the never-replace `create` and the
 * conditional `replaceIfUnchanged` contracts the real managers implement
 * (see the storage contract tests). A pack's fingerprint is its JSON.
 */
function createWorldPackDouble(packs: Map<string, StoredPack>): IWorldPackManager {
  const fingerprint = (pack: unknown) => JSON.stringify(pack);
  return {
    get: vi.fn(async (id: string) => packs.get(id) ?? null),
    save: vi.fn(async (id: string, pack: unknown) => {
      packs.set(id, pack as StoredPack);
    }),
    create: vi.fn(async (baseId: string, build: (id: string) => unknown) => {
      let packId = baseId;
      for (let n = 2; packs.has(packId); n++) packId = `${baseId}-${n}`;
      const pack = build(packId) as StoredPack;
      packs.set(packId, pack);
      return { packId, fingerprint: fingerprint(pack) };
    }),
    replaceIfUnchanged: vi.fn(async (id: string, expected: string, pack: unknown) => {
      const stored = packs.get(id);
      if (!stored) return { status: "missing" as const };
      if (fingerprint(stored) !== expected) return { status: "changed" as const };
      packs.set(id, pack as StoredPack);
      return { status: "replaced" as const, fingerprint: fingerprint(pack) };
    }),
    delete: vi.fn(async (id: string) => {
      packs.delete(id);
    }),
    list: vi.fn(async () => [...packs.keys()]),
  };
}

function worldSeed(seedId: string, name: string) {
  return {
    id: seedId,
    name,
    tagline: `${name}, a tagline`,
    aesthetic: {
      visualStyle: "Grimy industrial",
      tone: "Dread",
      themes: ["isolation"],
      inspirations: ["Alien"],
    },
    settings: {
      lethality: "high",
      magicLevel: "none",
      technologyLevel: "futuristic",
      supernaturalPresence: "subtle",
    },
  };
}

function sessionWithSeed(sessionId: string, seedId: string, name: string): SessionState {
  const session = createEmptySession(sessionId, sessionId);
  session.generation = createEmptyGenerationSession();
  session.generation.worldSeed = worldSeed(seedId, name);
  return session;
}

function createContext(sessions: SessionState[]) {
  const sessionMap = new Map(sessions.map((s) => [s.metadata.id, s]));
  const packs = new Map<string, StoredPack>();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessionMap),
    worldPacks: createWorldPackDouble(packs),
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
  return { ctx, sessionMap, packs };
}

describe("assemble_world_pack pack id", () => {
  it("saves a first assembly under the seed id", async () => {
    const { ctx, sessionMap, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
    ]);

    const result = await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);

    expect(result.packId).toBe("derelict-station");
    expect(result.message).not.toContain("Saved as");
    expect(packs.get("derelict-station")?.meta).toMatchObject({
      id: "derelict-station",
      name: "Derelict Station",
    });
    expect(sessionMap.get("gen-1")?.worldPackId).toBe("derelict-station");
  });

  it("gives a second world with the same seed id its own pack instead of replacing the first", async () => {
    const { ctx, sessionMap, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
      sessionWithSeed("gen-2", "derelict-station", "Another Derelict Station"),
    ]);

    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    const second = await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);

    expect(second.packId).toBe("derelict-station-2");
    expect(second.message).toContain(
      'Saved as "derelict-station-2": "derelict-station" belongs to another world.'
    );
    expect([...packs.keys()].sort()).toEqual(["derelict-station", "derelict-station-2"]);
    expect(packs.get("derelict-station")?.meta).toMatchObject({
      id: "derelict-station",
      name: "Derelict Station",
    });
    expect(packs.get("derelict-station-2")?.meta).toMatchObject({
      id: "derelict-station-2",
      name: "Another Derelict Station",
    });
    expect(sessionMap.get("gen-1")?.worldPackId).toBe("derelict-station");
    expect(sessionMap.get("gen-2")?.worldPackId).toBe("derelict-station-2");
  });

  it("replaces the session's own pack when it re-assembles", async () => {
    const { ctx, sessionMap, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
      sessionWithSeed("gen-2", "derelict-station", "Another Derelict Station"),
    ]);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);

    const session = sessionMap.get("gen-2")!;
    session.generation!.worldSeed = worldSeed(
      "derelict-station",
      "Another Derelict Station, Revised"
    );
    const again = await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);

    expect(again.packId).toBe("derelict-station-2");
    expect([...packs.keys()].sort()).toEqual(["derelict-station", "derelict-station-2"]);
    expect(packs.get("derelict-station-2")?.meta).toMatchObject({
      id: "derelict-station-2",
      name: "Another Derelict Station, Revised",
    });
    expect(packs.get("derelict-station")?.meta.name).toBe("Derelict Station");
  });

  it("leaves another world alone when its own pack was deleted and the id reused", async () => {
    const { ctx, sessionMap, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
      sessionWithSeed("gen-2", "derelict-station", "Another Derelict Station"),
    ]);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    await ctx.worldPacks.delete("derelict-station");
    await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);
    expect(packs.get("derelict-station")?.meta.name).toBe("Another Derelict Station");

    const again = await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);

    expect(again.packId).toBe("derelict-station-2");
    expect(again.message).toContain('"derelict-station" has changed');
    expect(packs.get("derelict-station")?.meta.name).toBe("Another Derelict Station");
    expect(sessionMap.get("gen-1")?.worldPackId).toBe("derelict-station-2");
  });

  it("says the old pack is gone when its suffixed pack was deleted and the seed id is free", async () => {
    const { ctx, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
      sessionWithSeed("gen-2", "derelict-station", "Another Derelict Station"),
    ]);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);
    await ctx.worldPacks.delete("derelict-station-2");
    await ctx.worldPacks.delete("derelict-station");

    const again = await assembleWorldPackTool.handler({ sessionId: "gen-2" }, ctx);

    expect(again.packId).toBe("derelict-station");
    expect(again.message).toContain(
      'Saved as "derelict-station": "derelict-station-2" no longer exists.'
    );
    expect(again.message).not.toContain("belongs to another world");
    expect(packs.get("derelict-station")?.meta.name).toBe("Another Derelict Station");
  });

  it("keeps edits made to its pack after assembly", async () => {
    const { ctx, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
    ]);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    const assembled = packs.get("derelict-station")!;
    packs.set("derelict-station", { ...assembled, meta: { ...assembled.meta, name: "Edited" } });

    const again = await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);

    expect(again.packId).toBe("derelict-station-2");
    expect(packs.get("derelict-station")?.meta.name).toBe("Edited");
  });

  it("re-assembles in place again after re-assembling in place", async () => {
    const { ctx, packs } = createContext([
      sessionWithSeed("gen-1", "derelict-station", "Derelict Station"),
    ]);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);
    const third = await assembleWorldPackTool.handler({ sessionId: "gen-1" }, ctx);

    expect(third.packId).toBe("derelict-station");
    expect([...packs.keys()]).toEqual(["derelict-station"]);
  });
});
