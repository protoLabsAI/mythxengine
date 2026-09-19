/**
 * load_world_pack returns bounded results (#796)
 *
 * MCP clients cap tool results (protoAgent: 50,000 characters) and a
 * whole pack is well over that. Runs against the real bundled packs.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { MCPToolEntry } from "@mythxengine/types";

// The state managers open the SQLite database at import time, so the
// data dir must point somewhere disposable before they load.
process.env.RPG_MCP_DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-load-world-pack-test-"));

const CLIENT_RESULT_CAP = 50_000;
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

let loadWorldPack: MCPToolEntry;
let packIds: string[];
const load = (args: Record<string, unknown>) =>
  loadWorldPack.handler(args) as Promise<Record<string, unknown>>;

beforeAll(async () => {
  const { importBundledPacks } = await import("../state/bundled-packs.js");
  const summary = await importBundledPacks();
  packIds = summary.imported;
  ({ loadWorldPackTool: loadWorldPack } = await import("../tools/worldpack/manage.js"));
}, 60_000);

describe("load_world_pack", () => {
  it("has bundled packs to load", () => {
    expect(packIds.length).toBeGreaterThan(0);
  });

  it("returns meta and section counts by default, well under a client's cap", async () => {
    for (const packId of packIds) {
      const result = await load({ packId });

      expect(result).toMatchObject({ packId, meta: { id: packId }, hasRules: false });
      expect(Object.keys(result.sections as object)).toEqual(ENTITY_SECTIONS);
      expect(result).not.toHaveProperty("pack");
      expect(JSON.stringify(result).length).toBeLessThan(5_000);
    }
  });

  it("pages through a section", async () => {
    const packId = packIds[0];
    const { sections } = await load({ packId });
    const total = (sections as Record<string, number>).items;
    expect(total).toBeGreaterThan(4);

    const first = await load({ packId, section: "items", limit: 4 });
    expect(first).toMatchObject({ section: "items", total, offset: 0, nextOffset: 4 });
    expect(first.entries).toHaveLength(4);

    const last = await load({ packId, section: "items", offset: total - 2, limit: 4 });
    expect(last.entries).toHaveLength(2);
    expect(last).not.toHaveProperty("nextOffset");
  });

  it("keeps every default-size page of every bundled pack under the cap", async () => {
    for (const packId of packIds) {
      for (const section of ENTITY_SECTIONS) {
        let offset: number | undefined = 0;
        while (offset !== undefined) {
          const page: Record<string, unknown> = await load({ packId, section, offset });
          const json = JSON.stringify(page);
          expect(json.length, `${packId} ${section} @${offset}`).toBeLessThan(CLIENT_RESULT_CAP);
          expect(json).not.toMatch(/"data:[^"]{257}/);
          offset = page.nextOffset as number | undefined;
        }
      }
    }
  });

  it("returns the whole pack only when asked", async () => {
    const { worldPackManager } = await import("../state/worldpacks.js");
    const packId = packIds[0];

    const result = await load({ packId, full: true });

    expect(result.pack).toEqual(await worldPackManager.get(packId));
  });

  it("reads the rules and narrative guidance blocks", async () => {
    const packId = packIds[0];
    expect(await load({ packId, section: "rules" })).toMatchObject({ content: null });
    const guidance = await load({ packId, section: "narrativeGuidance" });
    expect(guidance.content).toHaveProperty("plotHooks");
  });

  it("rejects `section` together with `full`", async () => {
    await expect(load({ packId: packIds[0], section: "npcs", full: true })).rejects.toThrow(
      /either `section` or `full: true`/
    );
  });
});
