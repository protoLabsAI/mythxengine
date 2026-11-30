import { defineConfig } from "vitest/config";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import react from "@vitejs/plugin-react";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "node",
    testTimeout: 15000,
    // Repairs the Web Storage globals that Vitest's jsdom environment
    // drops on Node >= 22 — see vitest.setup.ts for the mechanism.
    setupFiles: ["./vitest.setup.ts"],
    include: [
      "src/__tests__/**/*.test.{ts,tsx}",
      "src/**/__tests__/**/*.test.{ts,tsx}",
      "src/lib/cache/**/*.test.ts",
      "src/app/sw.test.ts",
      // Root-level script tests (scripts/ is in no package of its own).
      "../../scripts/__tests__/**/*.test.ts",
      "../../scripts/gm-evals/__tests__/**/*.test.ts",
    ],
    // Per-file environment is set via the @vitest-environment comment at the
    // top of each test file (e.g. "// @vitest-environment jsdom"). The
    // environmentMatchGlobs option was removed in vitest v4; the comment-based
    // approach is the supported alternative.
  },
  resolve: {
    alias: {
      "@/": join(__dirname, "src") + "/",
    },
  },
});
