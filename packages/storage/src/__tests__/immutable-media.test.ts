import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileMediaManager } from "../managers/media-manager.js";
import { WorldMediaManager } from "../managers/world-media-manager.js";
import type { MediaEntry } from "../schemas/media.js";

function entry(id: string, filename = `${id}.png`): MediaEntry {
  return {
    id,
    filename,
    mimeType: "image/png",
    createdAt: "2026-09-13T00:00:00.000Z",
    entityType: "npc",
    entityId: "captain",
    role: "portrait",
  };
}
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "immutable-media-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

for (const [kind, Manager] of [
  ["sessions", FileMediaManager],
  ["worlds", WorldMediaManager],
] as const) {
  describe(`${kind} immutable files`, () => {
    it("rejects different-byte filename reuse before metadata changes, including after delete", async () => {
      const manager = new Manager(root);
      const path = await manager.save("shared", entry("accepted"), Buffer.from("accepted"));
      await expect(
        manager.save("shared", entry("collision", "accepted.png"), Buffer.from("other"))
      ).rejects.toThrow("immutable");
      expect((await manager.list("shared")).map((item) => item.id)).toEqual(["accepted"]);
      expect(await readFile(path, "utf8")).toBe("accepted");
      await manager.delete("shared", "accepted");
      expect(await manager.get("shared", "accepted")).toBeNull();
      expect(await readFile(path, "utf8")).toBe("accepted");
      await expect(
        manager.save("shared", entry("collision", "accepted.png"), Buffer.from("other"))
      ).rejects.toThrow("immutable");
    });

    it("permits identical-byte retries without replacing the asset", async () => {
      const a = new Manager(root);
      const b = new Manager(root);
      const paths = await Promise.all([
        a.save("shared", entry("a", "shared.png"), Buffer.from("same")),
        b.save("shared", entry("b", "shared.png"), Buffer.from("same")),
      ]);
      expect(paths[0]).toBe(paths[1]);
      expect(await readFile(paths[0], "utf8")).toBe("same");
      expect(
        (await readdir(join(root, kind, "shared", "media"))).filter((file) => file.endsWith(".tmp"))
      ).toEqual([]);
    });

    it("never allows assets to overwrite metadata or the process lock", async () => {
      const manager = new Manager(root);
      for (const filename of [
        "manifest.json",
        "MANIFEST.JSON",
        ".manifest-lock.sqlite",
        "../outside.png",
        "nested/image.png",
      ]) {
        await expect(
          manager.save("shared", entry("bad", filename), Buffer.from("bad"))
        ).rejects.toThrow("Invalid media asset filename");
      }
      await manager.save("shared", entry("good"), Buffer.from("good"));
      expect(await manager.list("shared")).toHaveLength(1);
    });
  });
}

it("a colliding preview cannot overwrite or discard accepted bytes", async () => {
  const manager = new WorldMediaManager(root);
  const path = await manager.replaceByRole("shared", entry("accepted"), Buffer.from("accepted"));
  await expect(
    manager.saveAsPending("shared", entry("preview", "accepted.png"), Buffer.from("preview"))
  ).rejects.toThrow("immutable");
  expect(await manager.discardPending("shared", "npc", "captain", "portrait")).toBe(false);
  expect((await manager.listByEntity("shared", "npc", "captain")).map((item) => item.id)).toEqual([
    "accepted",
  ]);
  expect(await readFile(path, "utf8")).toBe("accepted");
});
