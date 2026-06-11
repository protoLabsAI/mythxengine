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
    },
  },
});
