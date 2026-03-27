import { defineConfig } from "tsup";
import { copyFileSync } from "fs";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "config/index": "src/config/index.ts",
    "subagents/index": "src/subagents/index.ts",
  },
  format: ["esm"],
  // Skip dts in tsup - workers don't respect NODE_OPTIONS memory limits
  // Manual type declarations in src/types.d.ts copied to dist on build
  dts: false,
  sourcemap: true,
  clean: true,
  splitting: false,
  external: [
    "@anthropic-ai/sdk",
    "@langchain/anthropic",
    "@langchain/core",
    "@langchain/langgraph",
    "@rpg-mcp/engine",
    "@rpg-mcp/prompts",
    "@rpg-mcp/tools",
    "@rpg-mcp/types",
    "@rpg-mcp/worlds",
    "zod",
    "@langfuse/langchain",
    "@langfuse/core",
    "@langfuse/tracing",
  ],
  onSuccess: async () => {
    // Copy manual type declarations to dist
    copyFileSync("src/types.d.ts", "dist/types.d.ts");
    // Copy config subpath type declarations
    copyFileSync("src/config/index.d.ts", "dist/config/index.d.ts");
  },
});
