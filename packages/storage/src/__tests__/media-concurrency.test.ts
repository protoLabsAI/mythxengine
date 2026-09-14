import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorldMediaManager } from "../managers/world-media-manager.js";
import { FileMediaManager } from "../managers/media-manager.js";
import { activeMediaLockCount, withMediaLock } from "../utils/media-lock.js";
import { createDatabase } from "../sqlite/connection.js";
import type { MediaEntry } from "../schemas/media.js";

function entry(id: string, overrides: Partial<MediaEntry> = {}): MediaEntry {
  return {
    id,
    filename: `${id}.png`,
    mimeType: "image/png",
    createdAt: "2026-09-13T00:00:00.000Z",
    entityType: "npc",
    entityId: id,
    role: "portrait",
    ...overrides,
  };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("media manifest transactions", () => {
  let root: string;
  const children: ChildProcess[] = [];
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "media-transactions-"));
  });
  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) {
        const exit = once(child, "exit");
        child.kill("SIGKILL");
        await exit;
      }
    }
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  function startChild(kind: string, mode: string) {
    const child = fork(new URL("./helpers/media-writer.ts", import.meta.url), [root, kind, mode], {
      execArgv: ["--import", "tsx"],
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    children.push(child);
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const ready = new Promise<unknown>((resolve, reject) => {
      child.once("message", resolve);
      child.once("error", reject);
      child.once("exit", () => reject(new Error(`Child exited before ready: ${stderr}`)));
    });
    const exit = once(child, "exit");
    return { child, ready, exit };
  }

  for (const [kind, Manager] of [
    ["worlds", WorldMediaManager],
    ["sessions", FileMediaManager],
  ] as const) {
    it(`${kind}: retains all concurrent saves across manager instances and canonical aliases`, async () => {
      const alias = `${root}-alias`;
      await symlink(root, alias, "dir");
      try {
        const managers = [new Manager(root), new Manager(alias), new Manager(join(root, "."))];
        await Promise.all(
          Array.from({ length: 30 }, (_, i) =>
            managers[i % managers.length].save("shared", entry(`image-${i}`), Buffer.from(`${i}`))
          )
        );
        const records = await managers[0].list("shared");
        expect(records).toHaveLength(30);
        expect(new Set(records.map((record) => record.id)).size).toBe(30);
        for (const record of records) {
          expect(await readFile(join(root, kind, "shared", "media", record.filename), "utf8")).toBe(
            record.id.replace("image-", "")
          );
        }
      } finally {
        await rm(alias, { force: true });
      }
    });

    it(`${kind}: a writer cannot read a manifest while a peer transaction is held`, async () => {
      const held = deferred();
      const release = deferred();
      const transaction = withMediaLock(join(root, kind, "shared", "media"), async () => {
        held.resolve();
        await release.promise;
      });
      await held.promise;
      const manager = new Manager(root);
      // Spy on the actual I/O seam: no competing read may occur while locked.
      const reader = vi.spyOn(
        manager as unknown as { readManifest(id: string): Promise<unknown> },
        "readManifest"
      );
      const waiting = manager.save("shared", entry("waiting"), Buffer.from("waiting"));
      try {
        // Different identities proceed while the shared manifest is held.
        await new Manager(root).save("other", entry("other"), Buffer.from("other"));
        await new Manager(join(root, "independent-root")).save(
          "shared",
          entry("other"),
          Buffer.from("other")
        );
        expect(reader).not.toHaveBeenCalled();
      } finally {
        release.resolve();
      }
      await Promise.all([transaction, waiting]);
      expect(reader).toHaveBeenCalledOnce();
    });

    it(`${kind}: retains parent and child process saves`, async () => {
      const child = startChild(kind, "write");
      expect(await child.ready).toBe("ready");
      const manager = new Manager(root);
      child.child.send("go");
      await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          manager.save("shared", entry(`parent-${i}`), Buffer.from(`parent-${i}`))
        )
      );
      expect(await child.exit).toEqual([0, null]);
      const records = await manager.list("shared");
      expect(records).toHaveLength(20);
      for (const record of records) {
        expect(await readFile(join(root, kind, "shared", "media", record.filename), "utf8")).toBe(
          record.id
        );
      }
    });

    it(`${kind}: competing process lock yields and is released when the owner crashes`, async () => {
      const child = startChild(kind, "hold");
      expect(await child.ready).toBe("locked");
      const db = createDatabase(join(root, kind, "shared", "media", ".manifest-lock.sqlite"));
      try {
        expect(() => db.exec("BEGIN IMMEDIATE")).toThrow(/locked/);
      } finally {
        db.close();
      }
      const manager = new Manager(root);
      const reader = vi.spyOn(
        manager as unknown as { readManifest(id: string): Promise<unknown> },
        "readManifest"
      );
      const waiting = manager.save("shared", entry("after-crash"), Buffer.from("after-crash"));
      // A timer fires even while the other process owns the SQLite lock.
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
      expect(reader).not.toHaveBeenCalled();
      child.child.kill("SIGKILL");
      await child.exit;
      await waiting;
      expect((await manager.list("shared")).map((record) => record.id)).toEqual(["after-crash"]);
    });

    it(`${kind}: a failed delete commit preserves its file and manifest`, async () => {
      const manager = new Manager(root);
      await manager.save("shared", entry("keep"), Buffer.from("keep"));
      const writer = vi
        .spyOn(manager as unknown as { writeManifest(): Promise<void> }, "writeManifest")
        .mockRejectedValueOnce(new Error("disk full"));
      await expect(manager.delete("shared", "keep")).rejects.toThrow("disk full");
      expect(await readFile(join(root, kind, "shared", "media", "keep.png"), "utf8")).toBe("keep");
      expect((await manager.list("shared")).map((record) => record.id)).toEqual(["keep"]);
      writer.mockRestore();
      await manager.delete("shared", "keep");
      expect(await manager.list("shared")).toEqual([]);
    });

    it(`${kind}: errors release the queue and corrupt manifests are not replaced`, async () => {
      const directory = join(root, kind, "shared", "media");
      await expect(
        withMediaLock(directory, async () => {
          throw new Error("write failed");
        })
      ).rejects.toThrow("write failed");
      await writeFile(join(directory, "manifest.json"), "{broken");
      await expect(
        new Manager(root).save("shared", entry("failed"), Buffer.from("failed"))
      ).rejects.toThrow();
      expect(await readFile(join(directory, "manifest.json"), "utf8")).toBe("{broken");
      await writeFile(join(directory, "manifest.json"), '{"entries":[]}');
      await new Manager(root).save("shared", entry("recovered"), Buffer.from("recovered"));
      expect(await new Manager(root).list("shared")).toHaveLength(1);
    });
  }

  it("mixed world mutations preserve unrelated entries and every surviving file", async () => {
    const a = new WorldMediaManager(root);
    const b = new WorldMediaManager(root);
    const data = Buffer.from("image");
    await a.save("shared", entry("unrelated"), data);
    await a.save("shared", entry("delete"), data);
    await a.save("shared", entry("replace"), data);
    await a.save("shared", entry("promote"), data);
    await a.saveAsPending("shared", entry("preview", { entityId: "promote" }), data);
    await a.saveAsPending("shared", entry("discard"), data);
    await Promise.all([
      a.replaceByRole("shared", entry("replacement", { entityId: "replace" }), data),
      b.promotePending("shared", "npc", "promote", "portrait"),
      a.discardPending("shared", "npc", "discard", "portrait"),
      b.delete("shared", "delete"),
      a.saveAsPending("shared", entry("new-preview"), data),
      b.save("shared", entry("new"), data),
    ]);
    const records = await a.list("shared");
    expect(records.map((record) => record.id).sort()).toEqual([
      "new",
      "new-preview",
      "preview",
      "replacement",
      "unrelated",
    ]);
    expect(records.find((record) => record.id === "preview")?.pending).toBe(false);
    for (const record of records) {
      expect(await readFile(join(root, "worlds", "shared", "media", record.filename))).toEqual(
        data
      );
    }
  });

  it("session save/delete overlap preserves unrelated records and shared filenames", async () => {
    const a = new FileMediaManager(root);
    const b = new FileMediaManager(root);
    const data = Buffer.from("image");
    await a.save("shared", entry("delete", { filename: "shared.png" }), data);
    await a.save("shared", entry("keep", { filename: "shared.png" }), data);
    await Promise.all([a.delete("shared", "delete"), b.save("shared", entry("new"), data)]);
    expect((await a.list("shared")).map((record) => record.id).sort()).toEqual(["keep", "new"]);
    expect(await readFile(join(root, "sessions", "shared", "media", "shared.png"))).toEqual(data);
  });

  it("world cleanup never removes a file referenced by an unrelated surviving entry", async () => {
    const manager = new WorldMediaManager(root);
    const data = Buffer.from("image");
    await manager.save("shared", entry("keep", { filename: "shared.png" }), data);
    await manager.save("shared", entry("replace", { filename: "shared.png" }), data);
    await manager.replaceByRole("shared", entry("replacement", { entityId: "replace" }), data);
    await manager.saveAsPending("shared", entry("discard", { filename: "shared.png" }), data);
    await manager.discardPending("shared", "npc", "discard", "portrait");
    await manager.save("shared", entry("delete", { filename: "shared.png" }), data);
    await manager.delete("shared", "delete");
    expect(await readFile(join(root, "worlds", "shared", "media", "shared.png"))).toEqual(data);
  });

  it("releases completed and failed in-process queue entries", async () => {
    const directory = join(root, "worlds", "shared", "media");
    expect(activeMediaLockCount()).toBe(0);
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        withMediaLock(directory, async () => {
          if (index === 7) throw new Error("expected failure");
        }).catch((error: unknown) => {
          if (!(error instanceof Error) || error.message !== "expected failure") throw error;
        })
      )
    );
    expect(activeMediaLockCount()).toBe(0);
    await withMediaLock(directory, async () => undefined);
    expect(activeMediaLockCount()).toBe(0);
  });
});
