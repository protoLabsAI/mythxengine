import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "node20",
  external: [
    "express",
    "ws",
    "@ai-sdk/anthropic",
    "ai",
    "@rpg-mcp/storage",
    "@rpg-mcp/tools",
    "@rpg-mcp/types",
    "@rpg-mcp/engine",
    "@rpg-mcp/prompts",
    "@rpg-mcp/worlds",
  ],
});
