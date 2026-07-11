import { defineConfig } from "tsup";
import { cpSync } from "fs";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    // Standalone "./skills" subpath entry — the public-repo extraction
    // (docs/public-repo-extraction-plan.md §1.2) needs the skills loader
    // reachable without pulling in langfuse-executor / generated / raw.
    skills: "src/skills.ts",
  },
  format: ["esm"],
  dts: {
    compilerOptions: {
      composite: false,
      incremental: false,
    },
  },
  sourcemap: true,
  clean: true,
  splitting: false,
  external: ["@langchain/core", "langfuse"],
  // Copy raw prompt files + on-demand skill .md files after build
  // (clean: true wipes dist between builds, so this restores both).
  onSuccess: async () => {
    cpSync("src/raw", "dist/raw", { recursive: true });
    cpSync("src/skills", "dist/skills", { recursive: true });
    console.log("Copied raw prompts to dist/raw and skills to dist/skills");
  },
});
