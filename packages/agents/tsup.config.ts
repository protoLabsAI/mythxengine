import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "config/index": "src/config/index.ts",
    "subagents/index": "src/subagents/index.ts",
  },
  format: ["esm"],
  // Skip dts in tsup - workers don't respect NODE_OPTIONS memory limits
  // Declaration files generated via separate tsc --emitDeclarationOnly
  dts: false,
  sourcemap: true,
  clean: true,
  splitting: false,
  external: [
    "@langchain/anthropic",
    "@langchain/core",
    "@langchain/langgraph",
    "@rpg-mcp/engine",
    "@rpg-mcp/prompts",
    "@rpg-mcp/tools",
    "@rpg-mcp/types",
    "@rpg-mcp/worlds",
    "zod",
  ],
});
