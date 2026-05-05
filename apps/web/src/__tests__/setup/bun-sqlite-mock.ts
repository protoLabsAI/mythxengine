/**
 * Vitest setup: redirect `require('bun:sqlite')` → better-sqlite3.
 *
 * connection.ts uses createRequire() to lazily load bun:sqlite so that
 * the module can be imported in Node without immediately throwing. Since
 * createRequire bypasses vite's resolve.alias, we patch Module._load
 * here so the require call lands on better-sqlite3 instead.
 *
 * Idempotent — vitest may load this file once per worker; if a previous
 * run already patched Module._load we skip rewrapping to avoid recursion.
 */
import { Module } from "node:module";
import BetterSQLite3 from "better-sqlite3";

// Wrap the default better-sqlite3 export to match bun:sqlite's named export
// shape: `import { Database } from "bun:sqlite"` → `{ Database: constructor }`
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
