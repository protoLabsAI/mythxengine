import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    "provider-failures": "src/provider-failures.ts",
    index: "src/index.ts",
    "config/index": "src/config/index.ts",
    // Schema-only entry (zod + @mythxengine/types, no fs): safe to import
    // from client components, unlike the config barrel's resolver.
    "config/schema": "src/config/connections-schema.ts",
    "subagents/index": "src/subagents/index.ts",
    "system-prompt": "src/system-prompt.ts",
  },
  format: ["esm"],
  // Native TypeScript emits declarations from checked source after bundling.
  dts: false,
  sourcemap: true,
  clean: true,
  splitting: false,
  external: [
    "@langchain/anthropic",
    "@langchain/core",
    "@langchain/langgraph",
    "@mythxengine/engine",
    "@mythxengine/prompts",
    "@mythxengine/tools",
    "@mythxengine/types",
    "@mythxengine/worlds",
    "zod",
  ],
});
