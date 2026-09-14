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
import {
  SessionWriteFenceError,
  SqliteSessionManager,
} from "../managers/sqlite-session-manager.js";
import { FrameTurnRequestManager } from "../managers/frame-turn-request-manager.js";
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
    it("atomically rejects a paused writer after another connection fences its lease", async () => {
      await a.create(seed("fenced", ["base"]));
      let now = Date.parse("2026-01-01T00:00:00.000Z");
      const ledger = new FrameTurnRequestManager(dbA, { leaseMs: 1_000, now: () => now });
      await ledger.register({
        requestId: "request-old",
        sessionId: "fenced",
        inputHash: "hash",
        expectedTurn: 0,
        ownerToken: "worker-old",
      });
      await ledger.tryClaim("request-old", "worker-old");

      const paused = await b.get("fenced");
      paused!.flags = ["stale-write"];
      now += 1_001;
      await expect(
        ledger.register({
          requestId: "request-new",
          sessionId: "fenced",
          inputHash: "next",
          expectedTurn: 0,
          ownerToken: "worker-new",
        })
      ).rejects.toMatchObject({ code: "SESSION_RECOVERY_REQUIRED" });

      await expect(
        b.saveFenced(paused!, {
          sessionId: "fenced",
          operationId: "request-old",
          ownerToken: "worker-old",
        })
      ).rejects.toBeInstanceOf(SessionWriteFenceError);
      a.invalidate("fenced");
      expect((await a.get("fenced"))!.flags).toEqual(["base"]);
    });

    it("refuses an earlier spread after this manager saves a newer snapshot", async () => {
      await a.create(seed("same-manager", ["base"]));
      const live = (await a.get("same-manager"))!;
      const earlier = { ...live, flags: ["lost"] };
      const later = { ...live, flags: ["winner"] };
      await a.save(later);
      await expect(a.save(earlier)).rejects.toBeInstanceOf(StaleSessionError);
      expect((await b.get("same-manager"))!.flags).toEqual(["winner"]);
    });

    it("does not borrow the cache revision for deep, serialized, or rebuilt copies", async () => {
      await a.create(seed("detached", ["base"]));
      const live = (await a.get("detached"))!;
      const copies = [structuredClone(live), JSON.parse(JSON.stringify(live)), seed("detached")];
      live.flags = ["winner"];
      await a.save(live);
      for (const copy of copies) {
        await expect(a.save(copy)).rejects.toBeInstanceOf(StaleSessionError);
      }
      expect((await b.get("detached"))!.flags).toEqual(["winner"]);
    });

    it("advances the saved object and cached copy without advancing old spreads", async () => {
      const created = seed("live", []);
      await a.create(created);
      created.flags.push("created");
      await a.save(created);
      const live = (await a.get("live"))!;
      expect(await a.get("live")).toBe(live);
      const stale = { ...live, flags: ["stale"] };
      live.flags.push("one");
      await a.save(live);
      live.flags.push("two");
      await a.save(live);
      const cached = (await a.get("live"))!;
      cached.flags.push("three");
      await a.save(cached);
      await expect(a.save(stale)).rejects.toBeInstanceOf(StaleSessionError);
      expect((await b.get("live"))!.flags).toEqual(["created", "one", "two", "three"]);
    });

    it("keeps read tokens out of persisted JSON and rejects a foreign manager's token", async () => {
      await a.create(seed("private-token"));
      const held = (await a.get("private-token"))!;
      await b.get("private-token");
      await expect(b.save(held)).rejects.toBeInstanceOf(StaleSessionError);
      const row = dbA.prepare("SELECT state FROM sessions WHERE id = ?").get("private-token") as {
        state: string;
      };
      expect(JSON.parse(row.state)).toEqual(structuredClone(held));
    });

    it("atomically rejects stale recovery review and exposes reconciliation across connections", async () => {
      await a.create(seed("recovery-cas", ["reviewed"]));
      let now = Date.parse("2026-01-01T00:00:00.000Z");
      const ledgerA = new FrameTurnRequestManager(dbA, { leaseMs: 1_000, now: () => now });
      const ledgerB = new FrameTurnRequestManager(dbB, { leaseMs: 1_000, now: () => now });
      await ledgerA.register({
        requestId: "uncertain-turn",
        sessionId: "recovery-cas",
        inputHash: "hash",
        expectedTurn: 0,
        ownerToken: "old-worker",
      });
      await ledgerA.tryClaim("uncertain-turn", "old-worker");
      now += 1_001;
      await ledgerA.inspectSessionRecovery("recovery-cas");
      const reviewed = dbA
        .prepare("SELECT revision FROM sessions WHERE id = ?")
        .get("recovery-cas") as { revision: number };

      const changed = await b.get("recovery-cas");
      await b.save({ ...changed!, flags: ["changed-after-review"] });
      await expect(
        ledgerA.resolveSessionRecovery({
          sessionId: "recovery-cas",
          recoveryId: "uncertain-turn",
          reviewToken: `session-revision:${reviewed.revision}`,
          frameId: "frame-0-projected",
          turn: 0,
        })
      ).resolves.toBe("session_changed");
      expect(await ledgerB.inspectSessionRecovery("recovery-cas")).toMatchObject({
        operationId: "uncertain-turn",
      });
      expect(await ledgerB.get("uncertain-turn")).toMatchObject({ status: "recovery_required" });

      const current = dbB
        .prepare("SELECT revision FROM sessions WHERE id = ?")
        .get("recovery-cas") as { revision: number };
      await expect(
        ledgerA.resolveSessionRecovery({
          sessionId: "recovery-cas",
          recoveryId: "uncertain-turn",
          reviewToken: `session-revision:${current.revision}`,
          frameId: "frame-0-projected",
          turn: 0,
        })
      ).resolves.toBe("resolved");
      expect(await ledgerB.inspectSessionRecovery("recovery-cas")).toBeNull();
      expect(await ledgerB.get("uncertain-turn")).toMatchObject({
        status: "cancelled",
        errorCode: "RECOVERY_REVIEWED",
        effectsMayHaveCommitted: true,
      });
    });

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
    it("retries a same-manager interleaving against the captured read revision", async () => {
      await a.create(seed("local-race", []));
      let calls = 0;
      const result = await a.mutate("local-race", async (draft) => {
        calls++;
        draft.flags.push("mine");
        if (calls === 1) {
          const live = (await a.get("local-race"))!;
          expect(live.flags).toEqual([]);
          live.flags.push("theirs");
          await a.save(live);
        }
        // An arbitrary replacement is supported because mutate captured
        // the read token before the callback, independently of this clone.
        return structuredClone(draft);
      });
      expect(calls).toBe(2);
      expect(result!.flags).toEqual(["theirs", "mine"]);
      expect((await b.get("local-race"))!.flags).toEqual(["theirs", "mine"]);
    });

    it("does not expose an abandoned mutation draft through its cache", async () => {
      await a.create(seed("failed-draft", []));
      await expect(
        a.mutate("failed-draft", (draft) => {
          draft.flags.push("uncommitted");
          throw new Error("callback failed");
        })
      ).rejects.toThrow("callback failed");
      expect((await a.get("failed-draft"))!.flags).toEqual([]);
      expect((await b.get("failed-draft"))!.flags).toEqual([]);
    });

    it("refuses to redirect a mutation to another session", async () => {
      await a.create(seed("source", []));
      await a.create(seed("target", ["untouched"]));
      await expect(
        a.mutate("source", (state) => ({
          ...state,
          metadata: { ...state.metadata, id: "target" },
        }))
      ).rejects.toThrow("cannot change the session ID");
      expect((await b.get("target"))!.flags).toEqual(["untouched"]);
    });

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
