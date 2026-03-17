import { defineConfig } from "vitest/config";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// The worktree shares the main repo's installed packages (via pnpm workspace symlinks)
// Main repo root is 4 levels up: apps/web -> apps -> worktree -> .worktrees -> repo root
const mainRepoRoot = join(__dirname, "..", "..", "..", "..");
const mainPackages = join(mainRepoRoot, "packages");
const mainWebNodeModules = join(mainRepoRoot, "apps", "web", "node_modules");

// AI SDK packages are installed locally in the worktree root node_modules
// (added during AI SDK migration feature work)
const worktreeRoot = join(__dirname, "..", "..");
const worktreeNodeModules = join(worktreeRoot, "node_modules");

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
  },
  resolve: {
    // Preserve symlinks so that @rpg-mcp/tools's node_modules/@rpg-mcp/engine resolves correctly
    preserveSymlinks: true,
    alias: {
      "@/": join(__dirname, "src") + "/",
      // Redirect package imports to the main repo's installed node_modules
      // (the worktree doesn't have its own installed packages)
      "zod": join(mainWebNodeModules, "zod", "index.js"),
      "@rpg-mcp/tools": join(mainPackages, "tools", "dist", "index.js"),
      "@rpg-mcp/types": join(mainPackages, "types", "dist", "index.js"),
      "@rpg-mcp/engine": join(mainPackages, "engine", "dist", "index.js"),
      "@rpg-mcp/worlds": join(mainPackages, "worlds", "dist", "index.js"),
      // AI SDK packages installed locally in worktree for migration feature
      "ai": join(worktreeNodeModules, "ai"),
      "@ai-sdk/anthropic": join(worktreeNodeModules, "@ai-sdk", "anthropic"),
    },
  },
});
