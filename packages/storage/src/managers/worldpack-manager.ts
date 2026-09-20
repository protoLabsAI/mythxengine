/**
 * File-based world pack manager
 *
 * Directory layout:
 *   worlds/<pack-id>/pack.json
 *   worlds/<pack-id>/summary.json (cached compact GM reference)
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm } from "fs/promises";
import { join } from "path";
import type { IWorldPackManager, ReplaceIfUnchangedResult } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";
import { atomicWriteFile } from "../utils/atomic-write.js";
import { ensureDir } from "../utils/ensure-dir.js";

/** Fingerprint of a pack as stored: its file text. */
function fingerprintOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** The pack.json text for a pack. */
function packText(pack: unknown): string {
  return JSON.stringify(pack, null, 2);
}

export class FileWorldPackManager implements IWorldPackManager {
  private cache = new Map<string, WorldContentPack>();
  private worldsDir: string;

  constructor(rootDir: string) {
    this.worldsDir = join(rootDir, "worlds");
  }

  private packDir(packId: string): string {
    return join(this.worldsDir, packId);
  }

  private packPath(packId: string): string {
    return join(this.packDir(packId), "pack.json");
  }

  async get(packId: string): Promise<WorldContentPack | null> {
    const cached = this.cache.get(packId);
    if (cached) return cached;

    try {
      const content = await readFile(this.packPath(packId), "utf-8");
      const pack = JSON.parse(content) as WorldContentPack;
      this.cache.set(packId, pack);
      return pack;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async getSummary(packId: string): Promise<WorldContentPack | null> {
    // For now, returns the full pack. A proper summary cache can
    // be added later (the summary generation logic lives in tools).
    return this.get(packId);
  }

  async save(packId: string, pack: unknown): Promise<void> {
    await ensureDir(this.packDir(packId));
    await atomicWriteFile(this.packPath(packId), packText(pack));
    this.cache.set(packId, pack as WorldContentPack);
  }

  async create(
    baseId: string,
    build: (packId: string) => unknown
  ): Promise<{ packId: string; fingerprint: string }> {
    await ensureDir(this.worldsDir);
    // A non-recursive mkdir claims the id atomically: it fails with
    // EEXIST when the pack (or a concurrent create) already holds it.
    for (let n = 1; ; n++) {
      const packId = n === 1 ? baseId : `${baseId}-${n}`;
      try {
        await mkdir(this.packDir(packId));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      }
      try {
        const pack = build(packId);
        const text = packText(pack);
        await atomicWriteFile(this.packPath(packId), text);
        this.cache.set(packId, pack as WorldContentPack);
        return { packId, fingerprint: fingerprintOf(text) };
      } catch (error) {
        await rm(this.packDir(packId), { recursive: true, force: true });
        throw error;
      }
    }
  }

  /**
   * Reads the file, not the cache. Not atomic across processes: the file
   * store is for single-process use (the shared database is SQLite).
   */
  async replaceIfUnchanged(
    packId: string,
    expectedFingerprint: string,
    pack: unknown
  ): Promise<ReplaceIfUnchangedResult> {
    let stored: string;
    try {
      stored = await readFile(this.packPath(packId), "utf-8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "missing" };
      throw error;
    }
    if (fingerprintOf(stored) !== expectedFingerprint) return { status: "changed" };

    const text = packText(pack);
    await atomicWriteFile(this.packPath(packId), text);
    this.cache.set(packId, pack as WorldContentPack);
    return { status: "replaced", fingerprint: fingerprintOf(text) };
  }

  async delete(packId: string): Promise<void> {
    this.cache.delete(packId);
    try {
      await rm(this.packDir(packId), { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  async list(): Promise<string[]> {
    try {
      await ensureDir(this.worldsDir);
      const entries = await readdir(this.worldsDir, { withFileTypes: true });
      const ids: string[] = [];
      for (const entry of entries) {
        if (entry.isDirectory()) {
          try {
            await readFile(join(this.worldsDir, entry.name, "pack.json"), "utf-8");
            ids.push(entry.name);
          } catch {
            // Skip directories without pack.json
          }
        }
      }
      return ids;
    } catch {
      return [];
    }
  }

  clearCache(): void {
    this.cache.clear();
  }
}
