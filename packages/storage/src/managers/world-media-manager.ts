/**
 * File-based media manager for world packs
 *
 * Files stored at worlds/<packId>/media/<filename>
 * Manifest at worlds/<packId>/media/manifest.json
 *
 * Concurrency model:
 *   Every operation that reads-then-writes the manifest takes a per-pack
 *   in-process mutex via withPackLock(). This serializes save / delete /
 *   replaceByRole calls for the same pack so two concurrent requests
 *   can't snapshot the same pre-write manifest, write back independently,
 *   and lose each other's mutations.
 *
 *   Single-process scope: this is enough for the current Next.js server
 *   topology. Multi-process or external writers would need a file-system
 *   lock (proper-lockfile etc.) layered on top.
 */

import { readFile, writeFile, rm } from "fs/promises";
import { join } from "path";
import type { MediaEntry, MediaManifest } from "../schemas/media.js";
import { atomicWriteJSON } from "../utils/atomic-write.js";
import { ensureDir } from "../utils/ensure-dir.js";

export class WorldMediaManager {
  private worldsDir: string;
  /**
   * Per-pack lock chain. Each entry is a tail Promise that the next
   * locked operation awaits before running. Ensures all read-modify-write
   * sequences for one packId are serialized while different packs proceed
   * in parallel.
   */
  private locks = new Map<string, Promise<void>>();

  constructor(rootDir: string) {
    this.worldsDir = join(rootDir, "worlds");
  }

  private mediaDir(packId: string): string {
    return join(this.worldsDir, packId, "media");
  }

  private manifestPath(packId: string): string {
    return join(this.mediaDir(packId), "manifest.json");
  }

  private async readManifest(packId: string): Promise<MediaManifest> {
    try {
      const content = await readFile(this.manifestPath(packId), "utf-8");
      return JSON.parse(content) as MediaManifest;
    } catch {
      return { entries: [] };
    }
  }

  private async writeManifest(packId: string, manifest: MediaManifest): Promise<void> {
    await ensureDir(this.mediaDir(packId));
    await atomicWriteJSON(this.manifestPath(packId), manifest);
  }

  /**
   * Run `fn` while holding the pack's manifest mutex. The next caller
   * for the same pack queues behind us. Errors propagate but do NOT
   * break the chain — the lock is released either way.
   */
  private async withPackLock<T>(packId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(packId) ?? Promise.resolve();
    let release: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Store the chained tail in a local so the cleanup compare below
    // can match by reference. previous.then(() => next) returns a
    // FRESH promise on each call, so calling it twice would never
    // equal the stored entry and the map would leak.
    const chainTail = previous.then(() => next);
    this.locks.set(packId, chainTail);
    try {
      await previous;
      return await fn();
    } finally {
      release!();
      // Best-effort cleanup so finished pack chains don't leak. We
      // only delete the entry if it still points at OUR `chainTail`
      // — a later caller might have already chained past us, and we
      // must not drop their tail.
      if (this.locks.get(packId) === chainTail) {
        this.locks.delete(packId);
      }
    }
  }

  async save(packId: string, entry: MediaEntry, data: Buffer): Promise<string> {
    return this.withPackLock(packId, async () => {
      const dir = this.mediaDir(packId);
      await ensureDir(dir);
      const filePath = join(dir, entry.filename);
      await writeFile(filePath, data);

      const manifest = await this.readManifest(packId);
      // Upsert by id — remove existing entry with same id before adding
      manifest.entries = manifest.entries.filter((e) => e.id !== entry.id);
      manifest.entries.push(entry);
      await this.writeManifest(packId, manifest);

      return filePath;
    });
  }

  /**
   * Atomic save + same-role sweep. Persists `entry` and removes every
   * other manifest entry for the same (entityType, entityId, role)
   * tuple — including their backing files — under a single manifest
   * lock. Replaces the previous list/save/delete sequence in callers
   * that produced same-role accumulation under concurrent regenerate/upload
   * requests.
   *
   * Returns the persisted file path (same shape as save()).
   */
  async replaceByRole(packId: string, entry: MediaEntry, data: Buffer): Promise<string> {
    return this.withPackLock(packId, async () => {
      const dir = this.mediaDir(packId);
      await ensureDir(dir);
      const filePath = join(dir, entry.filename);
      // Write the new file FIRST so a crash between this and the
      // manifest update leaves a stray file (which hydration ignores)
      // rather than a manifest pointing at a non-existent file.
      await writeFile(filePath, data);

      const manifest = await this.readManifest(packId);

      // Identify previous entries with the same (entityType, entityId, role)
      // so we can sweep their files after the manifest write succeeds.
      // Skip the new entry's own id in case the caller is overwriting
      // a known id (defense; normal flow uses fresh UUIDs).
      const previousSameRole = manifest.entries.filter(
        (e) =>
          e.entityType === entry.entityType &&
          e.entityId === entry.entityId &&
          e.role === entry.role &&
          e.id !== entry.id
      );

      // Manifest now contains the new entry and drops every same-role
      // peer (plus any prior entry with the same id, defensive against
      // upserting an existing UUID). Doing both in one write is the
      // whole point — partial visibility (peer entries lingering after
      // the new file's URL is in flight) is what produced the original
      // race.
      manifest.entries = manifest.entries.filter(
        (e) =>
          e.id !== entry.id &&
          !(
            e.entityType === entry.entityType &&
            e.entityId === entry.entityId &&
            e.role === entry.role
          )
      );
      manifest.entries.push(entry);
      await this.writeManifest(packId, manifest);

      // Manifest is durable; sweep the orphaned files. Best-effort —
      // a leftover file with no manifest entry is dead weight, not a
      // correctness bug, so missing/locked files don't fail the call.
      await Promise.all(
        previousSameRole.map(async (old) => {
          try {
            await rm(join(dir, old.filename), { force: true });
          } catch {
            // ignore — orphan file stays on disk, hydration won't see it
          }
        })
      );

      return filePath;
    });
  }

  async get(packId: string, mediaId: string): Promise<{ entry: MediaEntry; path: string } | null> {
    const manifest = await this.readManifest(packId);
    const entry = manifest.entries.find((e) => e.id === mediaId);
    if (!entry) return null;
    return { entry, path: join(this.mediaDir(packId), entry.filename) };
  }

  async list(packId: string): Promise<MediaEntry[]> {
    const manifest = await this.readManifest(packId);
    return manifest.entries;
  }

  async listByEntity(packId: string, entityType: string, entityId: string): Promise<MediaEntry[]> {
    const manifest = await this.readManifest(packId);
    return manifest.entries.filter((e) => e.entityType === entityType && e.entityId === entityId);
  }

  async delete(packId: string, mediaId: string): Promise<void> {
    return this.withPackLock(packId, async () => {
      const manifest = await this.readManifest(packId);
      const entry = manifest.entries.find((e) => e.id === mediaId);
      if (!entry) return;

      try {
        await rm(join(this.mediaDir(packId), entry.filename), { force: true });
      } catch {
        // ignore
      }

      manifest.entries = manifest.entries.filter((e) => e.id !== mediaId);
      await this.writeManifest(packId, manifest);
    });
  }
}
