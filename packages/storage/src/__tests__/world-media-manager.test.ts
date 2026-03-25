/**
 * Tests for WorldMediaManager
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { WorldMediaManager } from "../managers/world-media-manager.js";
import type { MediaEntry } from "../schemas/media.js";

describe("WorldMediaManager", () => {
  let tempDir: string;
  let manager: WorldMediaManager;

  const testBuffer = Buffer.from("fake-image-data");

  function makeEntry(overrides: Partial<MediaEntry> = {}): MediaEntry {
    return {
      id: overrides.id ?? "media-1",
      filename: overrides.filename ?? "test.png",
      mimeType: overrides.mimeType ?? "image/png",
      createdAt: overrides.createdAt ?? new Date().toISOString(),
      ...overrides,
    };
  }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "storage-world-media-"));
    manager = new WorldMediaManager(tempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("save() + get()", () => {
    it("writes file and manifest entry", async () => {
      const entry = makeEntry({ id: "img-1" });
      await manager.save("pack-1", entry, testBuffer);
      const result = await manager.get("pack-1", "img-1");
      expect(result).not.toBeNull();
      expect(result!.entry.id).toBe("img-1");
      expect(result!.path).toBeTruthy();
    });

    it("returns null for nonexistent media", async () => {
      const result = await manager.get("pack-1", "nope");
      expect(result).toBeNull();
    });

    it("stores files under worlds/<packId>/media/", async () => {
      const entry = makeEntry({ id: "img-2", filename: "portrait.png" });
      const filePath = await manager.save("pack-abc", entry, testBuffer);
      expect(filePath).toContain("worlds");
      expect(filePath).toContain("pack-abc");
      expect(filePath).toContain("media");
      expect(filePath).toContain("portrait.png");
    });
  });

  describe("list()", () => {
    it("returns all entries for a pack", async () => {
      await manager.save("pack-1", makeEntry({ id: "a" }), testBuffer);
      await manager.save("pack-1", makeEntry({ id: "b", filename: "b.png" }), testBuffer);
      const entries = await manager.list("pack-1");
      expect(entries).toHaveLength(2);
      const ids = entries.map((e) => e.id);
      expect(ids).toContain("a");
      expect(ids).toContain("b");
    });

    it("returns empty array for missing pack", async () => {
      const entries = await manager.list("nonexistent-pack");
      expect(entries).toEqual([]);
    });

    it("does not cross-contaminate between packs", async () => {
      await manager.save("pack-1", makeEntry({ id: "a" }), testBuffer);
      await manager.save("pack-2", makeEntry({ id: "b", filename: "b.png" }), testBuffer);
      const pack1Entries = await manager.list("pack-1");
      expect(pack1Entries).toHaveLength(1);
      expect(pack1Entries[0].id).toBe("a");
    });
  });

  describe("listByEntity()", () => {
    it("filters by entity type and ID", async () => {
      await manager.save(
        "pack-1",
        makeEntry({ id: "portrait", entityType: "npc", entityId: "npc-1" }),
        testBuffer
      );
      await manager.save(
        "pack-1",
        makeEntry({
          id: "scene",
          filename: "scene.png",
          entityType: "location",
          entityId: "loc-1",
        }),
        testBuffer
      );
      const results = await manager.listByEntity("pack-1", "npc", "npc-1");
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe("portrait");
    });

    it("returns empty array when no matches", async () => {
      await manager.save("pack-1", makeEntry({ entityType: "npc", entityId: "npc-1" }), testBuffer);
      const results = await manager.listByEntity("pack-1", "monster", "mon-1");
      expect(results).toEqual([]);
    });

    it("returns empty array for missing pack", async () => {
      const results = await manager.listByEntity("nonexistent-pack", "archetype", "arch-1");
      expect(results).toEqual([]);
    });
  });

  describe("delete()", () => {
    it("removes manifest entry after delete", async () => {
      await manager.save("pack-1", makeEntry({ id: "del-me" }), testBuffer);
      await manager.delete("pack-1", "del-me");
      const result = await manager.get("pack-1", "del-me");
      expect(result).toBeNull();
      const entries = await manager.list("pack-1");
      expect(entries.find((e) => e.id === "del-me")).toBeUndefined();
    });

    it("is idempotent for nonexistent media", async () => {
      await expect(manager.delete("pack-1", "nonexistent")).resolves.not.toThrow();
    });

    it("preserves other entries when deleting one", async () => {
      await manager.save("pack-1", makeEntry({ id: "keep" }), testBuffer);
      await manager.save("pack-1", makeEntry({ id: "remove", filename: "remove.png" }), testBuffer);
      await manager.delete("pack-1", "remove");
      const entries = await manager.list("pack-1");
      expect(entries).toHaveLength(1);
      expect(entries[0].id).toBe("keep");
    });
  });
});
