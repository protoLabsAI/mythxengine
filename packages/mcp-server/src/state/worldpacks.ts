/**
 * World pack persistence
 *
 * Delegates to @rpg-mcp/storage for world pack management.
 * Helper functions (getWorldBooksDir, getRulesDir) remain local.
 */

import { join } from "path";
import type { WorldContentPack } from "@rpg-mcp/worlds";
import { FileWorldPackManager } from "@rpg-mcp/storage";

// Default data directory
const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const BOOKS_DIR = join(DATA_DIR, "books");
const RULES_DIR = join(DATA_DIR, "rules");

// ============================================================================
// World Pack Manager (delegated to @rpg-mcp/storage)
// ============================================================================

const _fileWorldPackManager = new FileWorldPackManager(DATA_DIR);

/**
 * Get the directory for a world's generated books
 */
export function getWorldBooksDir(packId: string): string {
  return join(BOOKS_DIR, packId);
}

/**
 * Get the directory for shared rules
 */
export function getRulesDir(): string {
  return RULES_DIR;
}

/**
 * Save a world pack to disk
 */
export async function saveWorldPack(packId: string, worldPack: WorldContentPack): Promise<void> {
  return _fileWorldPackManager.save(packId, worldPack);
}

/**
 * Load a world pack from disk
 */
export async function loadWorldPack(packId: string): Promise<WorldContentPack | null> {
  return _fileWorldPackManager.get(packId);
}

/**
 * Delete a world pack
 */
export async function deleteWorldPack(packId: string): Promise<void> {
  return _fileWorldPackManager.delete(packId);
}

/**
 * List all world packs
 */
export async function listWorldPacks(): Promise<string[]> {
  return _fileWorldPackManager.list();
}

/**
 * World pack manager class for convenient access
 */
export class WorldPackManager {
  async get(packId: string): Promise<WorldContentPack | null> {
    return _fileWorldPackManager.get(packId);
  }

  async save(packId: string, pack: WorldContentPack): Promise<void> {
    return _fileWorldPackManager.save(packId, pack);
  }

  async delete(packId: string): Promise<void> {
    return _fileWorldPackManager.delete(packId);
  }

  async list(): Promise<string[]> {
    return _fileWorldPackManager.list();
  }

  clearCache(): void {
    _fileWorldPackManager.clearCache();
  }
}

// Singleton instance
export const worldPackManager = new WorldPackManager();
