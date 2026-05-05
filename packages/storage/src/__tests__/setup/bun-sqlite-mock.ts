/**
 * Vitest setup: redirect `require('bun:sqlite')` → better-sqlite3.
 *
 * connection.ts uses createRequire() to lazily load bun:sqlite. Vite's
 * resolve.alias intercepts static imports but not Node's createRequire,
 * so we patch Module._load here so any test that calls getDb() lands
 * on better-sqlite3.
 *
 * Idempotent — guarded with a marker so re-runs don't double-wrap.
 */
import { Module } from "node:module";
import BetterSQLite3 from "better-sqlite3";

const shimModule = { Database: BetterSQLite3 };

type LoadFn = (request: unknown, ...rest: unknown[]) => unknown;
type PatchedModule = { _load: LoadFn; __bunSqliteShimInstalled__?: boolean };

const moduleRef = Module as unknown as PatchedModule;
if (!moduleRef.__bunSqliteShimInstalled__) {
  const originalLoad = moduleRef._load;
  moduleRef._load = function (request: unknown, ...rest: unknown[]) {
    if (request === "bun:sqlite") return shimModule;
    return originalLoad.call(this, request, ...rest);
  };
  moduleRef.__bunSqliteShimInstalled__ = true;
}
