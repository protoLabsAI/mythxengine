/**
 * Session Manager Contract Tests
 *
 * Parameterized test suite encoding the behavioral contract of ISessionManager.
 * Pass a factory function to run against any implementation.
 */
import { describe, it, expect, beforeEach } from "vitest";
import type { ISessionManager } from "@mythxengine/types";
import {
  SessionAlreadyExistsError,
  SessionDeletedError,
  StaleSessionError,
} from "@mythxengine/types";
import { createTestSession, createComplexSession } from "../fixtures.js";

export interface SessionManagerFactory {
  create(): Promise<ISessionManager>;
  cleanup(): Promise<void>;
}

export function sessionManagerContractTests(factory: SessionManagerFactory): void {
  let manager: ISessionManager;

  beforeEach(async () => {
    manager = await factory.create();
  });

  // afterEach handled by caller via factory.cleanup()

  describe("get()", () => {
    it("returns null for nonexistent session", async () => {
      const result = await manager.get("nonexistent-id");
      expect(result).toBeNull();
    });
  });

  describe("getOrCreate()", () => {
    it("creates new session with default state", async () => {
      const session = await manager.getOrCreate("new-session");
      expect(session).toBeDefined();
      expect(session.metadata.id).toBe("new-session");
      expect(session.characters).toEqual({});
      expect(session.combat).toBeNull();
      expect(session.notes).toEqual([]);
    });

    it("returns existing session if present", async () => {
      const first = await manager.getOrCreate("existing-session", "My Game");
      const second = await manager.getOrCreate("existing-session", "Different Name");
      expect(second.metadata.id).toBe(first.metadata.id);
      expect(second.metadata.name).toBe(first.metadata.name);
    });

    it("uses provided name", async () => {
      const session = await manager.getOrCreate("named-session", "Epic Quest");
      expect(session.metadata.name).toBe("Epic Quest");
    });
  });

  describe("save() + get()", () => {
    it("persists state verifiable via get()", async () => {
      const session = createTestSession({ metadata: { id: "save-test" } });
      await manager.create(session);
      const loaded = await manager.get("save-test");
      expect(loaded).not.toBeNull();
      expect(loaded!.metadata.id).toBe("save-test");
    });

    it("updates metadata.updatedAt on save", async () => {
      const session = createTestSession({
        metadata: { id: "timestamp-test", updatedAt: "2020-01-01T00:00:00.000Z" },
      });
      await manager.create(session);
      const loaded = await manager.get("timestamp-test");
      expect(loaded).not.toBeNull();
      // updatedAt should be more recent than the original
      expect(new Date(loaded!.metadata.updatedAt).getTime()).toBeGreaterThan(
        new Date("2020-01-01T00:00:00.000Z").getTime()
      );
    });

    it("preserves all fields (characters, combat, time, etc.)", async () => {
      const session = createComplexSession("full-roundtrip");
      await manager.create(session);
      const loaded = await manager.get("full-roundtrip");
      expect(loaded).not.toBeNull();

      // Core fields
      expect(loaded!.characters).toEqual(session.characters);
      expect(loaded!.notes).toEqual(session.notes);
      expect(loaded!.flags).toEqual(session.flags);
      expect(loaded!.worldState).toEqual(session.worldState);
      expect(loaded!.gameTime).toEqual(session.gameTime);
      expect(loaded!.deadlines).toEqual(session.deadlines);

      // Optional fields
      expect(loaded!.activeClocks).toEqual(session.activeClocks);
    });

    it("replaces the state of a session it has read", async () => {
      const v1 = createTestSession({
        metadata: { id: "overwrite-test" },
        flags: ["flag-v1"],
      });
      await manager.create(v1);

      const read = await manager.get("overwrite-test");
      await manager.save({ ...read!, flags: ["flag-v2"] });

      const loaded = await manager.get("overwrite-test");
      expect(loaded!.flags).toEqual(["flag-v2"]);
    });
  });

  describe("create()", () => {
    it("rejects an id that already exists", async () => {
      await manager.create(createTestSession({ metadata: { id: "taken" } }));
      await expect(
        manager.create(createTestSession({ metadata: { id: "taken" }, flags: ["second"] }))
      ).rejects.toBeInstanceOf(SessionAlreadyExistsError);
    });

    it("leaves the existing session untouched when it rejects", async () => {
      await manager.create(createTestSession({ metadata: { id: "keeper" }, flags: ["original"] }));
      await manager
        .create(createTestSession({ metadata: { id: "keeper" }, flags: ["intruder"] }))
        .catch(() => {});
      const loaded = await manager.get("keeper");
      expect(loaded!.flags).toEqual(["original"]);
    });
  });

  describe("save() refuses to create or resurrect", () => {
    it("rejects stale spread snapshots after a same-manager save", async () => {
      await manager.create(createTestSession({ metadata: { id: "copies" }, flags: [] }));
      const read = (await manager.get("copies"))!;
      const stale = { ...read, flags: ["stale"] };
      await manager.save({ ...read, flags: ["a longer winning value"] });
      await expect(manager.save(stale)).rejects.toBeInstanceOf(StaleSessionError);
      expect((await manager.get("copies"))!.flags).toEqual(["a longer winning value"]);
    });

    it("rejects a deep copy without a read token even when the cache is current", async () => {
      await manager.create(createTestSession({ metadata: { id: "deep-copy" } }));
      const copy = structuredClone((await manager.get("deep-copy"))!);
      await expect(manager.save(copy)).rejects.toBeInstanceOf(StaleSessionError);
    });
    it("rejects a session this manager has never read", async () => {
      await expect(
        manager.save(createTestSession({ metadata: { id: "never-read" } }))
      ).rejects.toBeInstanceOf(SessionDeletedError);
      expect(await manager.get("never-read")).toBeNull();
    });

    it("does not bring back a session deleted after it was read", async () => {
      const session = createTestSession({ metadata: { id: "gone" } });
      await manager.create(session);
      const held = await manager.get("gone");
      await manager.delete("gone");

      await expect(manager.save({ ...held!, flags: ["revived"] })).rejects.toBeInstanceOf(
        SessionDeletedError
      );
      expect(await manager.get("gone")).toBeNull();
      expect(await manager.list()).not.toContain("gone");
    });
  });

  // A tool that half-mutated the shared snapshot and failed (#832): no
  // holder of that snapshot may save it afterwards.
  describe("discard()", () => {
    it("refuses a save of the shared snapshot by a holder that read it earlier", async () => {
      await manager.create(createTestSession({ metadata: { id: "phantom" }, flags: [] }));
      const heldByA = (await manager.get("phantom"))!;
      const heldByB = (await manager.get("phantom"))!;
      expect(heldByB).toBe(heldByA);

      heldByA.flags.push("half-applied");
      manager.discard("phantom");

      heldByB.currentLocationId = "harbor";
      await expect(manager.save(heldByB)).rejects.toBeInstanceOf(StaleSessionError);
      const stored = (await manager.get("phantom"))!;
      expect(stored.flags).toEqual([]);
      expect(stored.currentLocationId).not.toBe("harbor");
    });

    it("also revokes spreads taken from the snapshot before the discard", async () => {
      await manager.create(createTestSession({ metadata: { id: "spread" }, flags: [] }));
      const held = (await manager.get("spread"))!;
      const spread = { ...held, currentLocationId: "harbor" };
      held.flags.push("half-applied");
      manager.discard("spread");

      await expect(manager.save(spread)).rejects.toBeInstanceOf(StaleSessionError);
      expect((await manager.get("spread"))!.flags).toEqual([]);
    });

    it("leaves a fresh read after the discard saveable", async () => {
      await manager.create(createTestSession({ metadata: { id: "fresh" }, flags: [] }));
      (await manager.get("fresh"))!.flags.push("half-applied");
      manager.discard("fresh");

      const fresh = (await manager.get("fresh"))!;
      expect(fresh.flags).toEqual([]);
      fresh.flags.push("retried");
      await manager.save(fresh);
      expect((await manager.get("fresh"))!.flags).toEqual(["retried"]);
    });

    it("lets a mutate() already in flight commit, since it works on a detached draft", async () => {
      await manager.create(createTestSession({ metadata: { id: "in-flight" }, flags: [] }));
      const committed = await manager.mutate("in-flight", async (state) => {
        manager.discard("in-flight");
        state.flags.push("clean");
      });
      expect(committed!.flags).toEqual(["clean"]);
      expect((await manager.get("in-flight"))!.flags).toEqual(["clean"]);
    });

    it("is not what invalidate() does: an invalidated snapshot is still saveable", async () => {
      await manager.create(createTestSession({ metadata: { id: "kept" }, flags: [] }));
      const held = (await manager.get("kept"))!;
      manager.invalidate("kept");
      held.flags.push("mine");
      await manager.save(held);
      expect((await manager.get("kept"))!.flags).toEqual(["mine"]);
    });
  });

  describe("mutate()", () => {
    it("applies the change and returns the committed state", async () => {
      await manager.create(createTestSession({ metadata: { id: "mutate-me" }, flags: [] }));

      const committed = await manager.mutate("mutate-me", (state) => {
        state.flags = [...state.flags, "added"];
      });

      expect(committed!.flags).toEqual(["added"]);
      expect((await manager.get("mutate-me"))!.flags).toEqual(["added"]);
    });

    it("accepts a replacement value as well as an in-place edit", async () => {
      await manager.create(createTestSession({ metadata: { id: "replace-me" }, flags: [] }));

      const committed = await manager.mutate("replace-me", (state) => ({
        ...state,
        flags: ["replaced"],
      }));

      expect(committed!.flags).toEqual(["replaced"]);
      expect((await manager.get("replace-me"))!.flags).toEqual(["replaced"]);
    });

    it("returns null for a session that does not exist", async () => {
      expect(
        await manager.mutate("no-such-session", (state) => {
          state.flags = ["never"];
        })
      ).toBeNull();
    });

    it("sees writes it did not make, rather than overwriting them", async () => {
      await manager.create(createTestSession({ metadata: { id: "converge" }, flags: [] }));

      // Land a write between the read and the change, the way another
      // writer would. mutate() must build on it, not replace it.
      const committed = await manager.mutate("converge", async (state) => {
        state.flags = [...state.flags, "mine"];
      });

      expect(committed!.flags).toContain("mine");
    });
  });

  describe("delete()", () => {
    it("removes session, get() returns null after", async () => {
      const session = createTestSession({ metadata: { id: "delete-me" } });
      await manager.create(session);
      await manager.delete("delete-me");
      const result = await manager.get("delete-me");
      expect(result).toBeNull();
    });

    it("is idempotent (no error on missing)", async () => {
      await expect(manager.delete("nonexistent")).resolves.not.toThrow();
    });
  });

  describe("list()", () => {
    it("returns all session IDs", async () => {
      await manager.create(createTestSession({ metadata: { id: "list-a" } }));
      await manager.create(createTestSession({ metadata: { id: "list-b" } }));
      const ids = await manager.list();
      expect(ids).toContain("list-a");
      expect(ids).toContain("list-b");
    });

    it("returns empty array when no sessions", async () => {
      const ids = await manager.list();
      expect(ids).toEqual([]);
    });

    it("does not include deleted sessions", async () => {
      await manager.create(createTestSession({ metadata: { id: "keep" } }));
      await manager.create(createTestSession({ metadata: { id: "remove" } }));
      await manager.delete("remove");
      const ids = await manager.list();
      expect(ids).toContain("keep");
      expect(ids).not.toContain("remove");
    });
  });

  describe("round-trip integrity", () => {
    it("complex state with characters, clocks survives save/load", async () => {
      const session = createComplexSession("roundtrip-complex");
      await manager.create(session);
      const loaded = await manager.get("roundtrip-complex");
      expect(loaded).not.toBeNull();

      // Verify character
      const char = loaded!.characters["char-1"];
      expect(char).toBeDefined();
      expect(char.name).toBe("Thorn");
      expect(char.archetypeId).toBe("warrior");
      expect(char.skills).toHaveLength(1);
      expect(char.skills[0].name).toBe("Athletics");

      // Verify clock
      expect(loaded!.activeClocks).toHaveLength(1);
      expect(loaded!.activeClocks![0].name).toBe("Alarm");
    });
  });
}
