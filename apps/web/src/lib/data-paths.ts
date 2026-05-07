/**
 * Centralized data path resolution.
 *
 * Single source of truth for `DATA_DIR` and `DB_PATH`. Both the
 * web server (apps/web/server.ts, the gameplay-events sink writer)
 * and the route handlers (readers) import from here so they always
 * agree on which DB file to open.
 *
 * Resolution order:
 *   1. `RPG_MCP_DATA_DIR` env var (explicit override — Tauri /
 *      standalone production sets this)
 *   2. Walk up from `process.cwd()` looking for `pnpm-workspace.yaml`
 *      / `turbo.json` (monorepo root) and use `<root>/data`
 *   3. Fallback: `process.cwd()/data`
 *
 * Why repo-root walking instead of cwd-based: turbo runs `pnpm dev`
 * with cwd=apps/web, but the canonical dev DB lives at the repo
 * root (`<root>/data/mythx.db`). A previous attempt (#433) to
 * standardize on cwd-based broke because it pointed at an
 * auto-generated Drizzle-schema DB at `apps/web/data/mythx.db`
 * that doesn't match the `SqliteSessionManager`'s expected schema.
 *
 * Tauri / standalone runtimes don't have pnpm-workspace.yaml on
 * the path, so they fall through to env or cwd-based — they should
 * always set `RPG_MCP_DATA_DIR` explicitly.
 */

import { join, resolve } from "path";
import { existsSync } from "fs";

function findRepoRoot(): string | null {
  let dir = process.cwd();
  // Walk parents until we hit the filesystem root. The previous fixed
  // 5-iteration cap silently missed the monorepo root when scripts ran
  // from a deeply nested cwd (e.g. apps/web/src/components/.../*) — by
  // the time the loop exhausted we'd return null and silently fall
  // through to `cwd()/data` instead of `<root>/data`.
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml")) || existsSync(join(dir, "turbo.json"))) {
      return dir;
    }
    const parent = resolve(dir, "..");
    if (parent === dir) return null; // hit filesystem root, no marker found
    dir = parent;
  }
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
