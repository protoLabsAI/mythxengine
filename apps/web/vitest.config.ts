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
    setupFiles: ["src/__tests__/setup/bun-sqlite-mock.ts"],
    include: [
      "src/__tests__/**/*.test.{ts,tsx}",
      "src/**/__tests__/**/*.test.{ts,tsx}",
      "src/lib/cache/**/*.test.ts",
      "src/app/sw.test.ts",
    ],
    // Per-file environment is set via the @vitest-environment comment at the
    // top of each test file (e.g. "// @vitest-environment jsdom"). The
    // environmentMatchGlobs option was removed in vitest v4; the comment-based
    // approach is the supported alternative.
  },
  resolve: {
    alias: {
      "@/": join(__dirname, "src") + "/",
      // bun:sqlite is a Bun built-in not available under Node/vitest.
      // Redirect to a thin shim backed by better-sqlite3 for tests only.
      "bun:sqlite": join(__dirname, "src/__tests__/mocks/bun-sqlite.ts"),
    },
  },
});
