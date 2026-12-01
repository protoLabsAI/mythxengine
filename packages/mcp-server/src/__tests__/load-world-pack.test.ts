/**
 * load_world_pack returns bounded results (#796)
 *
 * MCP clients cap tool results (protoAgent: 50,000 characters) and a
 * whole pack is well over that. Calls go through a real MCP server and
 * client (in-memory transport), so what is measured is what a client
 * receives, and a result the SDK would reject fails here. Runs against
 * the real bundled packs; tests that need one specific pack use the
 * Cold Salvage demo world.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

// The state managers open the SQLite database at import time, so the
// data dir must point somewhere disposable before they load.
process.env.RPG_MCP_DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-load-world-pack-test-"));

const CLIENT_RESULT_CAP = 50_000;
/** The demo world: the one bundled pack every single-pack test reads. */
const COLD_SALVAGE = "world:bundled-cold-salvage";
/**
 * The summary's section list, pinned as a contract: a section added to
 * load_world_pack fails the summary test until it's added here. Paging
 * walks whatever the summary reports, so it covers a new section anyway.
 */
const ENTITY_SECTIONS = [
  "archetypes",
  "items",
  "monsters",
  "encounters",
  "conditions",
  "locations",
  "npcs",
  "factions",
  "situations",
  "arcs",
];

let client: Client;
let packIds: string[];

interface Sent {
  text: string;
  json: Record<string, unknown>;
}

async function call(args: Record<string, unknown>): Promise<Sent> {
  const result = await client.callTool({ name: "load_world_pack", arguments: args });
  const content = result.content as Array<{ type: string; text: string }>;
  if (result.isError) throw new Error(content[0]?.text);
  const text = content[0].text;
  return { text, json: JSON.parse(text) as Record<string, unknown> };
}

beforeAll(async () => {
  const { importBundledPacks } = await import("../state/bundled-packs.js");
  packIds = (await importBundledPacks()).imported;

  const { createMCPServer } = await import("../server.js");
  const { createToolRegistry } = await import("../tools/index.js");
  const server = createMCPServer(
    { name: "load-world-pack-test", version: "0" },
    {
      tools: createToolRegistry(),
      onError: (error, toolName) => ({
        message: `Error in ${toolName}: ${error.message}`,
        isError: true,
      }),
    }
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({ name: "load-world-pack-test-client", version: "0" });
  await client.connect(clientSide);
}, 60_000);

afterAll(async () => {
  await client?.close();
});

describe("load_world_pack", () => {
  it("has bundled packs to load", () => {
    expect(packIds.length).toBeGreaterThan(0);
    expect(packIds).toContain(COLD_SALVAGE);
  });

  it("returns meta and section counts by default, well under a client's cap", async () => {
    for (const packId of packIds) {
      const { text, json } = await call({ packId });

      expect(json).toMatchObject({ packId, meta: { id: packId } });
      expect(Object.keys(json.sections as object)).toEqual(ENTITY_SECTIONS);
      expect(json).not.toHaveProperty("pack");
      expect(text.length).toBeLessThan(5_000);
    }
  });

  it("reports `hasRules` from the pack's own rules block, not a constant", async () => {
    const { worldPackManager } = await import("../state/worldpacks.js");
    expect((await call({ packId: COLD_SALVAGE })).json.hasRules).toBe(true);

    // The same world without its rules block runs on engine defaults.
    const withoutRules = structuredClone((await worldPackManager.get(COLD_SALVAGE))!);
    delete withoutRules.rules;
    await worldPackManager.save("no-rules", {
      ...withoutRules,
      meta: { ...withoutRules.meta, id: "no-rules" },
    });
    expect((await call({ packId: "no-rules" })).json.hasRules).toBe(false);
    expect((await call({ packId: "no-rules", section: "rules" })).json).toMatchObject({
      block: null,
    });
  });

  it("pages through a section", async () => {
    const packId = COLD_SALVAGE;
    const total = ((await call({ packId })).json.sections as Record<string, number>).items;
    expect(total).toBeGreaterThan(4);

    const { json: first } = await call({ packId, section: "items", limit: 4 });
    expect(first).toMatchObject({ section: "items", total, offset: 0, nextOffset: 4 });
    expect(first.entries).toHaveLength(4);

    const { json: last } = await call({ packId, section: "items", offset: total - 2, limit: 4 });
    expect(last.entries).toHaveLength(2);
    expect(last).not.toHaveProperty("nextOffset");
  });

  it("keeps every page of every bundled pack under the cap as sent, at the largest page size", async () => {
    for (const packId of packIds) {
      const counts = (await call({ packId })).json.sections as Record<string, number>;
      for (const [section, count] of Object.entries(counts)) {
        let offset: number | undefined = 0;
        let seen = 0;
        while (offset !== undefined) {
          const { text, json } = await call({ packId, section, offset, limit: 50 });
          expect(text.length, `${packId} ${section} @${offset}`).toBeLessThan(CLIENT_RESULT_CAP);
          expect(text).not.toMatch(/"data:[^"]{257}/);
          seen += (json.entries as unknown[]).length;
          offset = json.nextOffset as number | undefined;
        }
        expect(seen, `${packId} ${section}`).toBe(count);
      }
    }
  });

  it("stops a page at the size budget, as sent, before the entity limit", async () => {
    // Cold Salvage has 2 situations, too few to reach the budget; 20 copies
    // of each make pages that would overflow without it.
    const { worldPackManager } = await import("../state/worldpacks.js");
    const pack = structuredClone(await worldPackManager.get(COLD_SALVAGE))!;
    const situations = Object.values(pack.situations ?? {});
    pack.situations = Object.fromEntries(
      Array.from({ length: 20 }, (_, copy) =>
        situations.map((s) => [`${s.id}-${copy}`, { ...s, id: `${s.id}-${copy}` }])
      ).flat()
    );
    await worldPackManager.save("many-situations", {
      ...pack,
      meta: { ...pack.meta, id: "many-situations" },
    });

    let offset: number | undefined = 0;
    let seen = 0;
    let cutBySize = 0;
    while (offset !== undefined) {
      const { text, json } = await call({
        packId: "many-situations",
        section: "situations",
        offset,
        limit: 50,
      });
      const entries = json.entries as unknown[];
      expect(text.length, `page @${offset}`).toBeLessThan(CLIENT_RESULT_CAP);
      if (json.nextOffset !== undefined && entries.length < 50) cutBySize++;
      seen += entries.length;
      offset = json.nextOffset as number | undefined;
    }
    expect(seen).toBe(situations.length * 20);
    expect(cutBySize).toBeGreaterThan(0);
  });

  it("points an entity too large for any page at its lookup tool, by its key", async () => {
    const { worldPackManager } = await import("../state/worldpacks.js");
    const pack = structuredClone(await worldPackManager.get(COLD_SALVAGE))!;
    // The key is what get_npc looks up; an imported pack's entity id may differ.
    const [npcId] = Object.keys(pack.npcs);
    pack.npcs[npcId] = {
      ...pack.npcs[npcId],
      id: "not-the-key",
      description: "x".repeat(60_000),
    };
    await worldPackManager.save("oversized", { ...pack, meta: { ...pack.meta, id: "oversized" } });

    const { text, json } = await call({ packId: "oversized", section: "npcs", limit: 50 });

    expect(text.length).toBeLessThan(CLIENT_RESULT_CAP);
    const entries = json.entries as Array<Record<string, unknown>>;
    expect(entries[0]).toMatchObject({ id: npcId });
    expect(entries[0].omitted).toContain(`Read it with get_npc ({ packId, npcId: "${npcId}" })`);
  });

  it("returns the whole pack only when asked", async () => {
    const { worldPackManager } = await import("../state/worldpacks.js");
    const packId = COLD_SALVAGE;

    const { json } = await call({ packId, full: true });

    expect(json.pack).toEqual(await worldPackManager.get(packId));
  });

  it("reads the rules and narrative guidance blocks through the MCP server", async () => {
    const { worldPackManager } = await import("../state/worldpacks.js");
    const packId = COLD_SALVAGE;
    const pack = (await worldPackManager.get(packId))!;

    // Cold Salvage replaces the ability set: four stats and three saves.
    const rules = (await call({ packId, section: "rules" })).json;
    expect(rules).toMatchObject({
      block: {
        abilities: { replace: expect.arrayContaining([expect.objectContaining({ id: "SAN" })]) },
      },
    });
    expect(rules.block).toEqual(pack.rules);
    const guidance = (await call({ packId, section: "narrativeGuidance" })).json;
    expect(guidance.block).toHaveProperty("plotHooks");
  });

  it("rejects `section` together with `full`", async () => {
    await expect(call({ packId: COLD_SALVAGE, section: "npcs", full: true })).rejects.toThrow(
      /either `section` or `full: true`/
    );
  });
});
