/* global console */
/**
 * ensure-built.mjs — Check if workspace packages have built dist/ files.
 * If any are missing, run turbo build --force. Otherwise skip.
 *
 * Used by `pnpm dev` to avoid rebuilding every time while still
 * preventing the stale-dist ghost from turbo's build cache.
 */

import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Always run from repo root regardless of cwd
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const SENTINEL_FILES = [
  "packages/types/dist/index.js",
  "packages/engine/dist/index.js",
  "packages/tools/dist/index.js",
  "packages/worlds/dist/index.js",
  "packages/prompts/dist/index.js",
  "packages/storage/dist/index.js",
  // Also check the resolved symlink paths that server.ts actually uses.
  // Turbo cache-hit can replay logs without restoring dist files.
  "apps/web/node_modules/@rpg-mcp/tools/dist/index.js",
  "apps/web/node_modules/@rpg-mcp/types/dist/index.js",
  "apps/web/node_modules/@rpg-mcp/engine/dist/index.js",
];

const missing = SENTINEL_FILES.filter((f) => !existsSync(join(REPO_ROOT, f)));

if (missing.length > 0) {
  console.log(`[ensure-built] Missing dist files: ${missing.join(", ")}`);
  const opts = { stdio: "inherit", cwd: REPO_ROOT };
  // Clean stale tsbuildinfo (composite mode skips emit if it thinks nothing changed)
  console.log("[ensure-built] Cleaning tsbuildinfo files...");
  execSync("find packages -name '*.tsbuildinfo' -delete", opts);
  // Build types first (other packages depend on it), then the rest
  console.log("[ensure-built] Building @rpg-mcp/types...");
  execSync("pnpm --filter @rpg-mcp/types build", opts);
  console.log("[ensure-built] Building remaining packages...");
  execSync(
    "turbo build --force --filter=@rpg-mcp/engine --filter=@rpg-mcp/tools --filter=@rpg-mcp/worlds --filter=@rpg-mcp/prompts --filter=@rpg-mcp/storage --filter=@rpg-mcp/mythx-theme",
    opts
  );
} else {
  console.log("[ensure-built] All packages built — skipping rebuild.");
}
