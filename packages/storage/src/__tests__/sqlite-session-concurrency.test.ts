/**
 * Multi-writer behaviour of SqliteSessionManager (#707).
 *
 * The database is shared: the web app and the MCP server are separate
 * processes on the same file, and the web app services concurrent
 * requests of its own. Two managers over one database is the smallest
 * honest model of that — each has its own cache, exactly as two processes
 * do — and everything here is a scenario that silently corrupted state
 * before revisions existed.
 *
 * The database is a temp file this test owns and deletes. No user data.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  SessionDeletedError,
  StaleSessionError,
  SessionAlreadyExistsError,
} from "@mythxengine/types";
import { createDatabase, type Database } from "../sqlite/connection.js";
import { initializeSchema } from "../sqlite/schema.js";
import { SqliteSessionManager } from "../managers/sqlite-session-manager.js";
import { createTestSession } from "./fixtures.js";

describe("SqliteSessionManager — concurrent writers", () => {
  let dir: string;
  let dbA: Database;
  let dbB: Database;
  let a: SqliteSessionManager;
  let b: SqliteSessionManager;

  /** Two connections to one file: the closest stand-in for two processes. */
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mythx-session-cas-"));
    const path = join(dir, "mythx.db");
    dbA = createDatabase(path);
    dbA.exec("PRAGMA journal_mode = WAL");
    initializeSchema(dbA);
    dbB = createDatabase(path);
    dbB.exec("PRAGMA journal_mode = WAL");

    a = new SqliteSessionManager(dbA);
    b = new SqliteSessionManager(dbB);
  });

  afterEach(() => {
    dbA.close();
    dbB.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const seed = (id: string, flags: string[] = []) => createTestSession({ metadata: { id }, flags });

  describe("reads", () => {
    it("picks up a write committed by another manager", async () => {
      await a.create(seed("shared", ["v1"]));
      // A now holds a cached snapshot at v1.
      expect((await a.get("shared"))!.flags).toEqual(["v1"]);

      const readByB = await b.get("shared");
      await b.save({ ...readByB!, flags: ["v2"] });

      // This is the reproduction from #707: A used to answer "v1" forever.
      expect((await a.get("shared"))!.flags).toEqual(["v2"]);
    });

    it("stops serving a session deleted out from under it", async () => {
      await a.create(seed("doomed"));
      expect(await a.get("doomed")).not.toBeNull();

      // Deleted by raw SQL, the way the world-pack cascade does it —
      // no manager involved, so no cache gets told.
      dbB.prepare("DELETE FROM sessions WHERE id = ?").run("doomed");

      expect(await a.get("doomed")).toBeNull();
    });
  });

  describe("writes", () => {
    it("refuses a save built on a superseded read", async () => {
      await a.create(seed("contested", ["base"]));
      const staleSnapshot = await a.get("contested");

      const fresh = await b.get("contested");
      await b.save({ ...fresh!, flags: ["b-won"] });

      await expect(a.save({ ...staleSnapshot!, flags: ["a-lost"] })).rejects.toBeInstanceOf(
        StaleSessionError
      );
      // B's write survived — that is the whole point.
      expect((await b.get("contested"))!.flags).toEqual(["b-won"]);
    });

    it("does not resurrect a session deleted by raw SQL", async () => {
      await a.create(seed("erased", ["before"]));
      const held = await a.get("erased");
      dbB.prepare("DELETE FROM sessions WHERE id = ?").run("erased");

      await expect(a.save({ ...held!, flags: ["after"] })).rejects.toBeInstanceOf(
        SessionDeletedError
      );

      const row = dbB.prepare("SELECT id FROM sessions WHERE id = ?").get("erased");
      expect(row == null).toBe(true);
      expect(await a.list()).not.toContain("erased");
    });

    it("does not resurrect a session deleted through the other manager", async () => {
      await a.create(seed("dropped"));
      const held = await a.get("dropped");
      await b.delete("dropped");

      await expect(a.save(held!)).rejects.toBeInstanceOf(SessionDeletedError);
      expect(await b.get("dropped")).toBeNull();
    });

    it("refuses to write a snapshot it never read", async () => {
      await a.create(seed("owned-by-a", ["a-state"]));

      // B has a session object but has never read the row, so it has no
      // revision to write against and must not guess.
      await expect(b.save(seed("owned-by-a", ["b-state"]))).rejects.toBeInstanceOf(
        StaleSessionError
      );
      expect((await a.get("owned-by-a"))!.flags).toEqual(["a-state"]);
    });

    it("lets only one of two creators win", async () => {
      await a.create(seed("first", ["a"]));
      await expect(b.create(seed("first", ["b"]))).rejects.toBeInstanceOf(
        SessionAlreadyExistsError
      );
      expect((await a.get("first"))!.flags).toEqual(["a"]);
    });
  });

  describe("mutate()", () => {
    it("keeps a concurrent writer's change instead of clobbering it", async () => {
      await a.create(seed("both", []));
      await a.get("both");

      // The interleaving that loses data with read-modify-write: B commits
      // while A is mid-change. A's retry must build on B's committed state.
      let interleaved = false;
      const committed = await a.mutate("both", async (state) => {
        if (!interleaved) {
          interleaved = true;
          const bView = await b.get("both");
          await b.save({ ...bView!, flags: [...bView!.flags, "from-b"] });
        }
        state.flags = [...state.flags, "from-a"];
      });

      expect(committed!.flags).toEqual(["from-b", "from-a"]);
      expect((await b.get("both"))!.flags).toEqual(["from-b", "from-a"]);
    });

    it("returns null when the session is deleted before it can commit", async () => {
      await a.create(seed("vanishing"));
      await b.delete("vanishing");
      expect(
        await a.mutate("vanishing", (state) => {
          state.flags = ["never"];
        })
      ).toBeNull();
    });
  });

  describe("invalidate()", () => {
    it("drops a snapshot so the next read consults the database", async () => {
      await a.create(seed("cached", ["v1"]));
      await a.get("cached");

      dbB.prepare("DELETE FROM sessions WHERE id = ?").run("cached");
      a.invalidate("cached");

      expect(await a.get("cached")).toBeNull();
    });
  });
});
