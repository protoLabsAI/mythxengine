/**
 * import_world_pack (#795)
 *
 * The round trip for export_world_pack, run on a real bundled pack.
 */

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { MCPToolEntry } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";

// The state managers open the SQLite database at import time, so the
// data dir must point somewhere disposable before they load.
const DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-import-world-pack-test-"));
process.env.RPG_MCP_DATA_DIR = DATA_DIR;

let importPack: MCPToolEntry;
let exportPack: MCPToolEntry;
let packs: {
  get(id: string): Promise<WorldContentPack | null>;
  save(id: string, pack: WorldContentPack): Promise<void>;
  delete(id: string): Promise<void>;
};
let sourceId: string;

const run = (tool: MCPToolEntry, args: Record<string, unknown>) =>
  tool.handler(args) as Promise<Record<string, unknown>>;

beforeAll(async () => {
  const { importBundledPacks } = await import("../state/bundled-packs.js");
  sourceId = (await importBundledPacks()).imported[0];
  ({ importWorldPackTool: importPack } = await import("../tools/worldpack/import.js"));
  ({ exportWorldPackTool: exportPack } = await import("../tools/worldpack/export.js"));
  ({ worldPackManager: packs } = await import("../state/worldpacks.js"));
}, 60_000);

describe("import_world_pack", () => {
  it("round-trips an exported pack losslessly", async () => {
    const original = structuredClone(await packs.get(sourceId));
    const exported = await run(exportPack, { packId: sourceId, format: "json" });
    const [file] = exported.files as string[];
    await packs.delete(sourceId);

    const result = await run(importPack, { path: file });

    expect(result).toMatchObject({ packId: sourceId, action: "created" });
    expect(await packs.get(sourceId)).toEqual(original);
  });

  it("restores a pack stored under an id other than its meta.id", async () => {
    // The web generator stores packs under a uuid with meta.id "world:<uuid>".
    const pack = structuredClone(await packs.get(sourceId))!;
    await packs.save("5f0c-uuid", { ...pack, meta: { ...pack.meta, id: "world:5f0c-uuid" } });
    const exported = await run(exportPack, { packId: "5f0c-uuid", format: "json" });
    const [file] = exported.files as string[];
    await packs.delete("5f0c-uuid");

    expect(await run(importPack, { path: file })).toMatchObject({
      packId: "5f0c-uuid",
      action: "created",
    });
    expect(await run(importPack, { path: file, overwrite: true })).toMatchObject({
      packId: "5f0c-uuid",
      action: "replaced",
    });
    expect(await packs.get("world:5f0c-uuid")).toBeNull();
  });

  it("refuses fields a world pack doesn't have instead of dropping them", async () => {
    const pack = structuredClone(await packs.get(sourceId))!;
    const withExtras = { ...pack, homebrew: { tables: [] }, meta: { ...pack.meta, author: "me" } };

    await expect(run(importPack, { pack: withExtras, packId: "extras" })).rejects.toThrow(
      /2 field\(s\) a world pack doesn't have:\n(homebrew\nmeta\.author|meta\.author\nhomebrew)/
    );
    expect(await packs.get("extras")).toBeNull();
  });

  it("refuses a stray field named like an inherited property", async () => {
    const pack = structuredClone(await packs.get(sourceId))!;
    const withStray = { ...pack, meta: { ...pack.meta, constructor: "x", toString: "y" } };

    await expect(run(importPack, { pack: withStray, packId: "stray" })).rejects.toThrow(
      /meta\.constructor\nmeta\.toString/
    );
  });

  it("does not echo the file's values in schema errors", async () => {
    const pack = structuredClone(await packs.get(sourceId))!;
    const probe = {
      ...pack,
      meta: { ...pack.meta, settings: { ...pack.meta.settings, lethality: "PROBE-SECRET-42" } },
    };

    const error = await run(importPack, { pack: probe, packId: "probe" }).catch((e: Error) => e);

    // zod 4 renamed the enum issue code `invalid_enum_value` -> `invalid_value`;
    // the formatter still renders only the path + generic code, never the value.
    expect(String(error)).toMatch(/meta\.settings\.lethality: invalid value/);
    expect(String(error)).not.toContain("PROBE-SECRET-42");
  });

  it("names the path and expected type for a wrong-typed field", async () => {
    const pack = structuredClone(await packs.get(sourceId))!;
    // `meta.name` must be a string; a number is an invalid_type issue.
    const wrongType = { ...pack, meta: { ...pack.meta, name: 123 as unknown as string } };

    const error = await run(importPack, { pack: wrongType, packId: "wrong-type" }).catch(
      (e: Error) => e
    );

    expect(String(error)).toMatch(/meta\.name: expected string/);
    // zod 4 dropped issue.received; the message must not depend on it.
    expect(String(error)).not.toMatch(/, got /);
    expect(await packs.get("wrong-type")).toBeNull();
  });

  it("keeps a relative path inside the export directory", async () => {
    await expect(run(importPack, { path: "../outside.json" })).rejects.toThrow(
      /must stay inside the export directory/
    );
    // A file whose name merely starts with ".." is inside it.
    await expect(run(importPack, { path: "..weird.json" })).rejects.toThrow(/Cannot read/);
  });

  it("reads only regular files", async () => {
    const dir = join(DATA_DIR, "not-a-file.json");
    mkdirSync(dir);
    await expect(run(importPack, { path: dir })).rejects.toThrow(/not a regular file/);
  });

  it("reads a relative path from the export directory", async () => {
    await run(exportPack, { packId: sourceId, format: "json" });

    const result = await run(importPack, {
      path: `${sourceId}.json`,
      packId: "relative-copy",
    });

    expect(result).toMatchObject({ packId: "relative-copy", action: "created" });
  });

  it("refuses to replace an existing pack unless asked", async () => {
    const pack = await packs.get(sourceId);

    await expect(run(importPack, { pack })).rejects.toThrow(/already exists.*overwrite: true/);

    const renamed = { ...pack!, meta: { ...pack!.meta, name: "Renamed" } };
    const result = await run(importPack, { pack: renamed, overwrite: true });
    expect(result).toMatchObject({ packId: sourceId, action: "replaced" });
    expect((await packs.get(sourceId))?.meta.name).toBe("Renamed");
  });

  it("puts a replaced pack's rules into effect", async () => {
    const { getRulesForSession } = await import("../state/rules.js");
    const session = { worldPackId: sourceId } as Parameters<typeof getRulesForSession>[0];
    const partial = async () =>
      (await getRulesForSession(session)).rules.mechanics.outcomeThresholds.partial;
    const pack = await packs.get(sourceId);
    // The bundled demo world declares its own threshold; the replacement
    // below must differ from it for the assertion to mean anything.
    expect(await partial()).toBe(pack!.rules?.mechanics?.outcomeThresholds?.partial);
    expect(await partial()).not.toBe(-2);

    const rules = pack!.rules;
    const withRules = {
      ...pack!,
      rules: {
        ...rules,
        mechanics: {
          ...rules?.mechanics,
          outcomeThresholds: { ...rules?.mechanics?.outcomeThresholds, partial: -2 },
        },
      },
    };
    await run(importPack, { pack: withRules, overwrite: true });

    expect(await partial()).toBe(-2);
  });

  it("refuses a pack id that isn't safe as a file name", async () => {
    const pack = await packs.get(sourceId);
    await expect(run(importPack, { pack, packId: "../escape" })).rejects.toThrow(
      /can only use letters, digits/
    );
    expect(await packs.get("../escape")).toBeNull();
  });

  it("imports under another id, leaving the original alone", async () => {
    const pack = await packs.get(sourceId);

    await run(importPack, { pack, packId: "a-copy" });

    expect((await packs.get("a-copy"))?.meta.id).toBe("a-copy");
    expect((await packs.get(sourceId))?.meta.id).toBe(sourceId);
  });

  it("refuses a pack that fails the world-pack schema and saves nothing", async () => {
    const file = join(DATA_DIR, "broken.json");
    writeFileSync(file, JSON.stringify({ meta: { id: "broken", name: "Broken" } }));

    await expect(run(importPack, { path: file })).rejects.toThrow(/Not a valid world pack/);
    expect(await packs.get("broken")).toBeNull();
  });

  it("refuses a pack with validation errors", async () => {
    const pack = structuredClone(await packs.get(sourceId))!;
    const [firstItem] = Object.values(pack.items);
    pack.monsters["dupe"] = { ...Object.values(pack.monsters)[0], id: firstItem.id };

    await expect(run(importPack, { pack, packId: "dupes" })).rejects.toThrow(/Duplicate ID/);
    expect(await packs.get("dupes")).toBeNull();
  });

  it("takes exactly one of path or pack", async () => {
    await expect(run(importPack, {})).rejects.toThrow(/exactly one of `path` or `pack`/);
    await expect(run(importPack, { path: "x.json", pack: {} })).rejects.toThrow(
      /exactly one of `path` or `pack`/
    );
  });
});
