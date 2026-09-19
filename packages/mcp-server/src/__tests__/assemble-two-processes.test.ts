/**
 * assemble_world_pack with another process on the same database (#794)
 *
 * The MCP server and the web app share one SQLite file, each with its own
 * world-pack store and cache. Re-assembly must not replace a pack the
 * other process edited, or another world that took a deleted pack's id.
 * Two connections to one file stand in for the two processes.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SessionState, ToolContext } from "@mythxengine/types";
import { createEmptyGenerationSession, createEmptySession } from "@mythxengine/types";
import {
  createDatabase,
  initializeSchema,
  SqliteSessionManager,
  SqliteWorldPackManager,
  type Database,
} from "@mythxengine/storage";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { assembleWorldPackTool } from "@mythxengine/tools";

function seededSession(sessionId: string, name: string): SessionState {
  const session = createEmptySession(sessionId, sessionId);
  session.generation = createEmptyGenerationSession();
  session.generation.worldSeed = {
    id: "station",
    name,
    tagline: `${name}, a tagline`,
    aesthetic: { visualStyle: "Grimy", tone: "Dread", themes: ["isolation"], inspirations: [] },
    settings: {
      lethality: "high",
      magicLevel: "none",
      technologyLevel: "futuristic",
      supernaturalPresence: "subtle",
    },
  };
  return session;
}

describe("assemble_world_pack across processes", () => {
  let dir: string;
  let mcpDb: Database;
  let webDb: Database;
  let web: SqliteWorldPackManager;
  let ctx: ToolContext;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "assemble-processes-"));
    mcpDb = createDatabase(join(dir, "mythx.db"));
    initializeSchema(mcpDb);
    webDb = createDatabase(join(dir, "mythx.db"));
    web = new SqliteWorldPackManager(webDb);
    const sessions = new SqliteSessionManager(mcpDb);
    await sessions.create(seededSession("gen", "Derelict Station"));
    ctx = {
      sessions,
      worldPacks: new SqliteWorldPackManager(mcpDb),
      getRules: async () => getDefaultRulesContext(),
      eventBus: { publish: () => {}, subscribe: () => () => {}, psubscribe: () => () => {} },
    };
  });

  afterEach(() => {
    mcpDb.close();
    webDb.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const assemble = () => assembleWorldPackTool.handler({ sessionId: "gen" }, ctx);
  const nameIn = async (id: string) =>
    ((await web.get(id)) as { meta: { name: string } } | null)?.meta.name;

  it("re-assembles in place while nobody else touched the pack", async () => {
    await assemble();
    const again = await assemble();

    expect(again.packId).toBe("station");
    expect(await web.list()).toEqual(["station"]);
  });

  it("keeps an edit the other process made after assembly", async () => {
    await assemble();
    await ctx.worldPacks.get("station"); // warm the MCP process's cache
    const assembled = (await web.get("station")) as { meta: { name: string } };
    await web.save("station", { ...assembled, meta: { ...assembled.meta, name: "Edited" } });

    const again = await assemble();

    expect(again.packId).toBe("station-2");
    expect(await nameIn("station")).toBe("Edited");
  });

  it("leaves alone another world that took the id after a delete", async () => {
    await assemble();
    await ctx.worldPacks.get("station");
    await web.delete("station");
    await web.create("station", (id) => ({ meta: { id, name: "Someone else's world" } }));

    const again = await assemble();

    expect(again.packId).toBe("station-2");
    expect(again.message).toContain('"station" has changed');
    expect(await nameIn("station")).toBe("Someone else's world");
  });
});
