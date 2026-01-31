import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "adapters/index": "src/adapters/index.ts",
    "context/index": "src/context/index.ts",
    "events/index": "src/events/index.ts",
  },
  format: ["esm"],
  target: "es2022",
  outDir: "dist",
  dts: {
    compilerOptions: {
      composite: false,
      incremental: false,
    },
  },
  sourcemap: true,
  clean: true,
  splitting: false,
  minify: false,
  external: [
    // Workspace dependencies - keep external to avoid bundling
    "@rpg-mcp/engine",
    "@rpg-mcp/types",
    "@rpg-mcp/worlds",
    // Runtime dependencies - keep external
    "lodash-es",
    "zod",
    "zod-to-json-schema",
  ],
});
