/**
 * File-based media manager for world packs
 *
 * Files stored at worlds/<packId>/media/<filename>
 * Manifest at worlds/<packId>/media/manifest.json
 */

import { readFile, writeFile, rm } from "fs/promises";
import { join } from "path";
import type { MediaEntry, MediaManifest } from "../schemas/media.js";
import { atomicWriteJSON } from "../utils/atomic-write.js";
import { ensureDir } from "../utils/ensure-dir.js";

export class WorldMediaManager {
  private worldsDir: string;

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

  async save(packId: string, entry: MediaEntry, data: Buffer): Promise<string> {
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
  }
}
