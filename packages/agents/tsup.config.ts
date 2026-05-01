import { defineConfig } from "tsup";
import { copyFileSync } from "fs";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "config/index": "src/config/index.ts",
    "subagents/index": "src/subagents/index.ts",
    "system-prompt": "src/system-prompt.ts",
  },
  format: ["esm"],
  // Skip dts in tsup - workers don't respect NODE_OPTIONS memory limits
  // Manual type declarations in src/types.d.ts copied to dist on build
  dts: false,
  sourcemap: true,
  clean: true,
  splitting: false,
  external: [
    "@langchain/anthropic",
    "@langchain/core",
    "@langchain/langgraph",
    "@langfuse/langchain",
    "@mythxengine/engine",
    "@mythxengine/prompts",
    "@mythxengine/tools",
    "@mythxengine/types",
    "@mythxengine/worlds",
    "zod",
  ],
  onSuccess: async () => {
    // Copy manual type declarations to dist
    copyFileSync("src/types.d.ts", "dist/types.d.ts");
    // Copy config subpath type declarations
    copyFileSync("src/config/index.d.ts", "dist/config/index.d.ts");
    // Copy system-prompt subpath type declarations
    copyFileSync("src/system-prompt.d.ts", "dist/system-prompt.d.ts");
  },
});
