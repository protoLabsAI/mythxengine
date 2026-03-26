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

const SENTINEL_FILES = [
  "packages/types/dist/index.js",
  "packages/engine/dist/index.js",
  "packages/tools/dist/index.js",
  "packages/worlds/dist/index.js",
  "packages/prompts/dist/index.js",
  "packages/storage/dist/index.js",
];

const missing = SENTINEL_FILES.filter((f) => !existsSync(f));

if (missing.length > 0) {
  console.log(`[ensure-built] Missing dist files: ${missing.join(", ")}`);
  console.log("[ensure-built] Running turbo build --force...");
  execSync(
    "turbo build --force --filter=@rpg-mcp/types --filter=@rpg-mcp/engine --filter=@rpg-mcp/tools --filter=@rpg-mcp/worlds --filter=@rpg-mcp/prompts --filter=@rpg-mcp/storage --filter=@rpg-mcp/mythx-theme",
    { stdio: "inherit" }
  );
} else {
  console.log("[ensure-built] All packages built — skipping rebuild.");
}
