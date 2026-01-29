/**
 * World pack persistence
 *
 * Manages saving/loading world packs to disk.
 */

import { readFile, writeFile, mkdir, rm, readdir } from "fs/promises";
import { join } from "path";
import type { WorldContentPack } from "@rpg-mcp/worlds";

// Default data directory
const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const WORLDS_DIR = join(DATA_DIR, "worlds");
const BOOKS_DIR = join(DATA_DIR, "books");
const RULES_DIR = join(DATA_DIR, "rules");

function getWorldPackPath(packId: string): string {
  return join(WORLDS_DIR, `${packId}.world.json`);
}

/**
 * Get the directory for a world's generated books
 */
export function getWorldBooksDir(packId: string): string {
  validatePackId(packId);
  return join(BOOKS_DIR, packId);
}

/**
 * Get the directory for shared rules
 */
export function getRulesDir(): string {
  return RULES_DIR;
}

/**
 * Validate pack ID format
 */
function validatePackId(packId: string): void {
  if (!/^[a-z0-9-_]+$/i.test(packId)) {
    throw new Error(
      `Invalid pack ID: ${packId}. Must contain only alphanumeric characters, hyphens, and underscores`
    );
  }
}

/**
 * Save a world pack to disk
 */
export async function saveWorldPack(packId: string, worldPack: WorldContentPack): Promise<void> {
  validatePackId(packId);
  await mkdir(WORLDS_DIR, { recursive: true });

  const path = getWorldPackPath(packId);
  await writeFile(path, JSON.stringify(worldPack, null, 2), "utf-8");
}

/**
 * Load a world pack from disk
 */
export async function loadWorldPack(packId: string): Promise<WorldContentPack | null> {
  validatePackId(packId);

  try {
    const path = getWorldPackPath(packId);
    const content = await readFile(path, "utf-8");
    return JSON.parse(content) as WorldContentPack;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/**
 * Delete a world pack
 */
export async function deleteWorldPack(packId: string): Promise<void> {
  validatePackId(packId);

  try {
    const path = getWorldPackPath(packId);
    await rm(path, { force: true });
  } catch {
    // Ignore errors (file may not exist)
  }
}

/**
 * List all world packs
 */
export async function listWorldPacks(): Promise<string[]> {
  try {
    await mkdir(WORLDS_DIR, { recursive: true });
    const files = await readdir(WORLDS_DIR);
    return files
      .filter((f) => f.endsWith(".world.json"))
      .map((f) => f.replace(".world.json", ""));
  } catch {
    return [];
  }
}

/**
 * World pack manager class for convenient access
 */
export class WorldPackManager {
  private cache: Map<string, WorldContentPack> = new Map();

  async get(packId: string): Promise<WorldContentPack | null> {
    // Check cache first
    const cached = this.cache.get(packId);
    if (cached) {
      return cached;
    }

    const pack = await loadWorldPack(packId);
    if (pack) {
      this.cache.set(packId, pack);
    }
    return pack;
  }

  async save(packId: string, pack: WorldContentPack): Promise<void> {
    await saveWorldPack(packId, pack);
    this.cache.set(packId, pack);
  }

  async delete(packId: string): Promise<void> {
    await deleteWorldPack(packId);
    this.cache.delete(packId);
  }

  async list(): Promise<string[]> {
    return listWorldPacks();
  }

  clearCache(): void {
    this.cache.clear();
  }
}

// Singleton instance
export const worldPackManager = new WorldPackManager();
