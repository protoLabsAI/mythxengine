/**
 * World Pack Manager Contract Tests
 *
 * Parameterized test suite encoding the behavioral contract of IWorldPackManager.
 */
import { describe, it, expect, beforeEach } from "vitest";
import type { IWorldPackManager } from "@mythxengine/types";
import { createTestWorldPack } from "../fixtures.js";

export interface WorldPackManagerFactory {
  create(): Promise<IWorldPackManager>;
  cleanup(): Promise<void>;
}

export function worldPackManagerContractTests(factory: WorldPackManagerFactory): void {
  let manager: IWorldPackManager;

  beforeEach(async () => {
    manager = await factory.create();
  });

  describe("get()", () => {
    it("returns null for nonexistent pack", async () => {
      const result = await manager.get("nonexistent");
      expect(result).toBeNull();
    });
  });

  describe("save() + get()", () => {
    it("round-trips correctly", async () => {
      const pack = createTestWorldPack("save-test", "Test World");
      await manager.save("save-test", pack);
      const loaded = await manager.get("save-test");
      expect(loaded).not.toBeNull();
      expect((loaded as Record<string, unknown>).meta).toEqual(pack.meta);
    });

    it("overwrites existing pack", async () => {
      const v1 = createTestWorldPack("overwrite", "Version 1");
      await manager.save("overwrite", v1);

      const v2 = createTestWorldPack("overwrite", "Version 2");
      await manager.save("overwrite", v2);

      const loaded = await manager.get("overwrite");
      expect((loaded as Record<string, unknown>).meta).toEqual(v2.meta);
    });
  });

  describe("create()", () => {
    const metaOf = async (packId: string) =>
      ((await manager.get(packId)) as Record<string, { id: string; name: string }> | null)?.meta;

    it("saves under the base id when it is free", async () => {
      const { packId, fingerprint } = await manager.create("fresh", (id) =>
        createTestWorldPack(id, "Fresh")
      );
      expect(packId).toBe("fresh");
      expect(fingerprint).toMatch(/\S/);
      expect(await metaOf("fresh")).toMatchObject({ id: "fresh", name: "Fresh" });
    });

    it("never replaces an existing pack; takes the next free suffix instead", async () => {
      await manager.save("taken", createTestWorldPack("taken", "First"));
      await manager.save("taken-2", createTestWorldPack("taken-2", "Second"));

      const { packId } = await manager.create("taken", (id) => createTestWorldPack(id, "Third"));

      expect(packId).toBe("taken-3");
      expect(await metaOf("taken")).toMatchObject({ id: "taken", name: "First" });
      expect(await metaOf("taken-2")).toMatchObject({ id: "taken-2", name: "Second" });
      expect(await metaOf("taken-3")).toMatchObject({ id: "taken-3", name: "Third" });
    });

    it("gives concurrent creates of the same base id distinct ids", async () => {
      const ids = (
        await Promise.all(
          ["A", "B", "C"].map((name) =>
            manager.create("race", (id) => createTestWorldPack(id, `World ${name}`))
          )
        )
      ).map((created) => created.packId);

      expect(new Set(ids).size).toBe(3);
      expect((await manager.list()).filter((id) => id.startsWith("race")).sort()).toEqual(
        [...ids].sort()
      );
    });
  });

  describe("replaceIfUnchanged()", () => {
    const nameOf = async (packId: string) =>
      ((await manager.get(packId)) as { meta: { name: string } } | null)?.meta.name;

    it("replaces a pack that still has the expected fingerprint", async () => {
      const { fingerprint } = await manager.create("mine", (id) => createTestWorldPack(id, "v1"));

      const first = await manager.replaceIfUnchanged(
        "mine",
        fingerprint,
        createTestWorldPack("mine", "v2")
      );
      expect(first).toMatchObject({ status: "replaced" });
      expect(await nameOf("mine")).toBe("v2");

      // The new fingerprint chains; the old one no longer matches.
      const next = first.status === "replaced" ? first.fingerprint : "";
      expect(
        await manager.replaceIfUnchanged("mine", fingerprint, createTestWorldPack("mine", "v3"))
      ).toEqual({ status: "changed" });
      expect(
        await manager.replaceIfUnchanged("mine", next, createTestWorldPack("mine", "v3"))
      ).toMatchObject({ status: "replaced" });
      expect(await nameOf("mine")).toBe("v3");
    });

    it("leaves a pack alone once it was saved over", async () => {
      const { fingerprint } = await manager.create("edited", (id) =>
        createTestWorldPack(id, "Assembled")
      );
      await manager.save("edited", createTestWorldPack("edited", "Edited by hand"));

      const result = await manager.replaceIfUnchanged(
        "edited",
        fingerprint,
        createTestWorldPack("edited", "Re-assembled")
      );

      expect(result).toEqual({ status: "changed" });
      expect(await nameOf("edited")).toBe("Edited by hand");
    });

    it("reports a deleted pack as missing and does not recreate it", async () => {
      const { fingerprint } = await manager.create("gone", (id) => createTestWorldPack(id));
      await manager.delete("gone");

      const result = await manager.replaceIfUnchanged(
        "gone",
        fingerprint,
        createTestWorldPack("gone")
      );

      expect(result).toEqual({ status: "missing" });
      expect(await manager.get("gone")).toBeNull();
    });
  });

  describe("delete()", () => {
    it("removes pack", async () => {
      const pack = createTestWorldPack("delete-me");
      await manager.save("delete-me", pack);
      await manager.delete("delete-me");
      const result = await manager.get("delete-me");
      expect(result).toBeNull();
    });

    it("is idempotent", async () => {
      await expect(manager.delete("nonexistent")).resolves.not.toThrow();
    });
  });

  describe("list()", () => {
    it("returns all pack IDs", async () => {
      await manager.save("pack-a", createTestWorldPack("pack-a"));
      await manager.save("pack-b", createTestWorldPack("pack-b"));
      const ids = await manager.list();
      expect(ids).toContain("pack-a");
      expect(ids).toContain("pack-b");
    });

    it("returns empty array when empty", async () => {
      const ids = await manager.list();
      expect(ids).toEqual([]);
    });

    it("does not include deleted packs", async () => {
      await manager.save("keep", createTestWorldPack("keep"));
      await manager.save("remove", createTestWorldPack("remove"));
      await manager.delete("remove");
      const ids = await manager.list();
      expect(ids).toContain("keep");
      expect(ids).not.toContain("remove");
    });
  });

  describe("round-trip integrity", () => {
    it("full WorldContentPack with all fields survives save/load", async () => {
      const pack = createTestWorldPack("roundtrip", "Full Pack");
      await manager.save("roundtrip", pack);
      const loaded = await manager.get("roundtrip");
      expect(loaded).not.toBeNull();

      const loadedPack = loaded as Record<string, unknown>;
      expect(loadedPack.meta).toEqual(pack.meta);
      expect(loadedPack.archetypes).toEqual(pack.archetypes);
      expect(loadedPack.items).toEqual(pack.items);
      expect(loadedPack.monsters).toEqual(pack.monsters);
      expect(loadedPack.encounters).toEqual(pack.encounters);
      expect(loadedPack.conditions).toEqual(pack.conditions);
      expect(loadedPack.locations).toEqual(pack.locations);
      expect(loadedPack.npcs).toEqual(pack.npcs);
      expect(loadedPack.narrativeGuidance).toEqual(pack.narrativeGuidance);
    });
  });
}
