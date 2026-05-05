import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      // bun:sqlite is a Bun built-in not available under Node/vitest.
      // Redirect to a thin shim backed by better-sqlite3 for tests only.
      "bun:sqlite": resolve(__dirname, "src/__tests__/mocks/bun-sqlite.ts"),
    },
  },
  test: {
    globals: true,
    setupFiles: ["src/__tests__/setup/bun-sqlite-mock.ts"],
  },
});
