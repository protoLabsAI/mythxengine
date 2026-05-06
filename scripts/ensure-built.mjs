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
  "packages/mythx-theme/dist/index.js",
  // Also check the resolved symlink paths that server.ts actually uses.
  // Turbo cache-hit can replay logs without restoring dist files. Only
  // include packages that apps/web depends on DIRECTLY — pnpm doesn't
  // create symlinks for transitive workspace deps in app `node_modules`,
  // so listing them here would force a never-satisfiable rebuild every
  // dev start (engine and storage are loaded via tools/agents).
  "apps/web/node_modules/@mythxengine/tools/dist/index.js",
  "apps/web/node_modules/@mythxengine/types/dist/index.js",
  "apps/web/node_modules/@mythxengine/mythx-theme/dist/index.js",
];

const missing = SENTINEL_FILES.filter((f) => !existsSync(join(REPO_ROOT, f)));

if (missing.length > 0) {
  console.log(`[ensure-built] Missing dist files: ${missing.join(", ")}`);
  const opts = { stdio: "inherit", cwd: REPO_ROOT };
  // Clear turbo's local cache — phantom cache-hits replay logs without restoring dist/
  console.log("[ensure-built] Clearing turbo local cache...");
  execSync(
    "find . -name '.turbo' -not -path '*/node_modules/*' -exec rm -rf {} + 2>/dev/null; true",
    opts
  );
  // Clean stale tsbuildinfo (composite mode skips emit if it thinks nothing changed)
  console.log("[ensure-built] Cleaning tsbuildinfo files...");
  execSync("find packages -name '*.tsbuildinfo' -delete", opts);
  // Build types first (other packages depend on it), then the rest
  console.log("[ensure-built] Building @mythxengine/types...");
  execSync("pnpm --filter @mythxengine/types build", opts);
  console.log("[ensure-built] Building remaining packages...");
  execSync(
    "turbo build --force --filter=@mythxengine/engine --filter=@mythxengine/tools --filter=@mythxengine/worlds --filter=@mythxengine/prompts --filter=@mythxengine/storage --filter=@mythxengine/mythx-theme",
    opts
  );
} else {
  console.log("[ensure-built] All packages built — skipping rebuild.");
}
