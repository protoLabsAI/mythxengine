/**
 * Centralized data path resolution for the web app.
 *
 * Resolves the data directory reliably:
 * 1. RPG_MCP_DATA_DIR env var (explicit override)
 * 2. Walk up from process.cwd() looking for pnpm-workspace.yaml (monorepo root)
 * 3. Fallback to process.cwd()/data
 *
 * Note: import.meta.url doesn't work reliably in Next.js server components
 * because webpack bundles rewrite file paths. We use cwd-walking instead.
 */

import { join, resolve } from "path";
import { existsSync } from "fs";

function findRepoRoot(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml")) || existsSync(join(dir, "turbo.json"))) {
      return dir;
    }
    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const repoRoot = findRepoRoot();

/** The data directory where mythx.db lives */
export const DATA_DIR =
  process.env.RPG_MCP_DATA_DIR || (repoRoot ? join(repoRoot, "data") : join(process.cwd(), "data"));

/** Path to the SQLite database */
export const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

// Log once at startup for debugging
if (process.env.NODE_ENV === "development") {
  console.log(`[data-paths] DB: ${DB_PATH} (exists: ${existsSync(DB_PATH)})`);
}
