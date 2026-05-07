/**
 * Centralized data path resolution for the web app.
 *
 * Resolves to the SAME path that `apps/web/server.ts` uses for the
 * gameplay-events sink:
 *   1. `RPG_MCP_DATA_DIR` env var (explicit override)
 *   2. `process.cwd()/data`
 *
 * Both server.ts (sink writer) and route handlers (readers) must
 * agree. A previous version of this file walked up to the monorepo
 * root looking for `pnpm-workspace.yaml`, which silently diverged
 * from server.ts's cwd-based path — the sink wrote to
 * `apps/web/data/mythx.db` (turbo runs `pnpm dev` with
 * cwd=apps/web) while routes read from `<repo>/data/mythx.db`
 * (different file). Routes that read gameplay_events (e.g.
 * `/api/training/rate` resolving a turn id) silently saw zero rows.
 *
 * Tauri / standalone runtimes set their own cwd (or
 * `RPG_MCP_DATA_DIR`), so cwd-based resolution still works there.
 */

import { join } from "path";
import { existsSync } from "fs";

/** The data directory where mythx.db lives */
export const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");

/** Path to the SQLite database */
export const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

// Log once at startup for debugging
if (process.env.NODE_ENV === "development") {
  console.log(`[data-paths] DB: ${DB_PATH} (exists: ${existsSync(DB_PATH)})`);
}
