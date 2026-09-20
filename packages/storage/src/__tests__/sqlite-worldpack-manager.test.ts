/**
 * Run world pack manager contract tests against SqliteWorldPackManager.
 */
import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase, type Database, type Statement } from "../sqlite/connection.js";
import {
  worldPackManagerContractTests,
  type WorldPackManagerFactory,
} from "./contracts/worldpack-manager.contract.js";
import { SqliteWorldPackManager } from "../managers/sqlite-worldpack-manager.js";
import { initializeSchema } from "../sqlite/schema.js";
import { createTestWorldPack } from "./fixtures.js";

describe("SqliteWorldPackManager", () => {
  let db: Database;

  const factory: WorldPackManagerFactory = {
    async create() {
      db = createDatabase(":memory:");
      initializeSchema(db);
      return new SqliteWorldPackManager(db);
    },
    async cleanup() {
      db.close();
    },
  };

  afterEach(async () => {
    await factory.cleanup();
  });

  worldPackManagerContractTests(factory);
});

describe("SqliteWorldPackManager across processes", () => {
  // Two connections to one file stand in for the MCP server and the web
  // app, each with its own manager and cache.
  let dir: string;
  let mcpDb: Database;
  let webDb: Database;
  afterEach(() => {
    mcpDb?.close();
    webDb?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const open = () => {
    dir = mkdtempSync(join(tmpdir(), "worldpack-processes-"));
    mcpDb = createDatabase(join(dir, "mythx.db"));
    initializeSchema(mcpDb);
    webDb = createDatabase(join(dir, "mythx.db"));
    return { mcp: new SqliteWorldPackManager(mcpDb), web: new SqliteWorldPackManager(webDb) };
  };
  const nameIn = async (manager: SqliteWorldPackManager, id: string) =>
    ((await manager.get(id)) as { meta: { name: string } } | null)?.meta.name;

  it("does not replace a pack the other process edited, even from a warm cache", async () => {
    const { mcp, web } = open();
    const { fingerprint } = await mcp.create("station", (id) => createTestWorldPack(id, "v1"));
    await mcp.get("station"); // warm this process's cache
    await web.save("station", createTestWorldPack("station", "Edited in the World Forge"));

    const result = await mcp.replaceIfUnchanged(
      "station",
      fingerprint,
      createTestWorldPack("station", "Re-assembled")
    );

    expect(result).toEqual({ status: "changed" });
    expect(await nameIn(web, "station")).toBe("Edited in the World Forge");
  });

  it("does not replace another world that took a deleted pack's id", async () => {
    const { mcp, web } = open();
    const { fingerprint } = await mcp.create("station", (id) => createTestWorldPack(id, "Ours"));
    await mcp.get("station");
    await web.delete("station");
    await web.create("station", (id) => createTestWorldPack(id, "Someone else's world"));

    const result = await mcp.replaceIfUnchanged(
      "station",
      fingerprint,
      createTestWorldPack("station", "Re-assembled")
    );

    expect(result).toEqual({ status: "changed" });
    expect(await nameIn(web, "station")).toBe("Someone else's world");
  });
});

describe("SqliteWorldPackManager.create when another writer takes the id first", () => {
  it("retries on the primary-key conflict and takes the next free id", async () => {
    const db = createDatabase(":memory:");
    initializeSchema(db);
    await new SqliteWorldPackManager(db).save("taken", createTestWorldPack("taken", "First"));

    // The id check misses once, as if another process inserted "taken"
    // between this process's check and its insert.
    let missed = false;
    const racing: Database = {
      prepare(sql: string): Statement {
        const statement = db.prepare(sql);
        if (!sql.startsWith("SELECT 1 FROM world_packs")) return statement;
        return {
          run: (...params) => statement.run(...params),
          all: (...params) => statement.all(...params),
          get: (...params) => {
            if (missed) return statement.get(...params);
            missed = true;
            return undefined;
          },
        };
      },
      exec: (sql) => db.exec(sql),
      transaction: (fn) => db.transaction(fn),
      close: () => db.close(),
    };

    const { packId } = await new SqliteWorldPackManager(racing).create("taken", (id) =>
      createTestWorldPack(id, "Second")
    );

    expect(missed).toBe(true);
    expect(packId).toBe("taken-2");
    const first = new SqliteWorldPackManager(db);
    expect(((await first.get("taken")) as { meta: { name: string } }).meta.name).toBe("First");
    db.close();
  });
});
