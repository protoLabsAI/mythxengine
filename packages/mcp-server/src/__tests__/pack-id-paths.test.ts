/**
 * A pack id reaches the filesystem, so it has to be one safe path segment
 * (#840). `save_book_result` and the rulebook writer both take an id
 * straight from their input, and `getWorldBooksDir` joins it under the
 * books directory — an id like `../../evil` used to resolve outside it.
 */

import { existsSync, mkdtempSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { MCPToolEntry } from "@mythxengine/types";

// The state managers open the SQLite database at import time, so the data
// dir must point somewhere disposable before they load.
const DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-pack-id-paths-test-"));
process.env.RPG_MCP_DATA_DIR = DATA_DIR;

let saveBook: MCPToolEntry;
let exportPack: MCPToolEntry;
let getWorldBooksDir: (packId: string) => string;
let packs: { save(id: string, pack: unknown): Promise<void> };

beforeAll(async () => {
  const state = await import("../state/worldpacks.js");
  getWorldBooksDir = state.getWorldBooksDir;
  packs = state.worldPackManager as typeof packs;
  const books = await import("../tools/books/worldbooks.js");
  saveBook = books.saveBookResultTool;
  exportPack = (await import("../tools/worldpack/export.js")).exportWorldPackTool;
});

/** Ids that would leave the books directory, or aren't a path segment. */
const UNSAFE = [
  "../../tmp/evil",
  "..",
  ".",
  "world/../../etc",
  "nested/child",
  "/absolute",
  "",
  "-leading-dash",
  "with space",
  "with\u0000null",
];

describe("pack ids that reach the filesystem", () => {
  it.each(UNSAFE)("refuses %j", (packId) => {
    expect(() => getWorldBooksDir(packId)).toThrow(/Pack id .* can only use letters, digits/);
  });

  it.each(["world:bundled-aethelgard", "derelict-station-2", "a", "UPPER_case-1"])(
    "takes the real id %j",
    (packId) => {
      expect(getWorldBooksDir(packId)).toBe(join(DATA_DIR, "books", packId));
    }
  );

  it("save_book_result writes nothing outside the books directory", async () => {
    // Unique per run: the path it would escape to is shared (the temp
    // root), so a fixed name would see an earlier run's escapee
    const packId = `../escaped-${randomUUID().slice(0, 8)}`;
    const wouldLandAt = resolve(join(DATA_DIR, "books"), packId);

    await expect(
      saveBook.handler({ packId, bookType: "gm", content: "should never be written" })
    ).rejects.toThrow(/Pack id/);

    expect(wouldLandAt.startsWith(join(DATA_DIR, "books"))).toBe(false);
    expect(existsSync(wouldLandAt)).toBe(false);
  });

  it("export_world_pack refuses to write a stored pack whose id isn't safe", async () => {
    // A pack stored before the guard existed can still carry one, so the
    // id is checked at the write rather than trusted for coming from the
    // store
    const packId = "../escaped-export";
    await packs.save(packId, { meta: { id: packId, name: "Legacy" }, npcs: {} });

    await expect(exportPack.handler({ packId })).rejects.toThrow(/Pack id/);
    expect(existsSync(resolve(join(DATA_DIR, "exports"), packId + ".json"))).toBe(false);
  });

  it("save_book_result still writes under a real id", async () => {
    const result = (await saveBook.handler({
      packId: "world:test-pack",
      bookType: "gm",
      content: "# GM Book",
    })) as { path: string };

    expect(result.path).toContain(join(DATA_DIR, "books", "world:test-pack"));
    expect(existsSync(result.path)).toBe(true);
  });
});
