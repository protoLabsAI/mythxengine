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
    include: [
      "src/__tests__/**/*.test.{ts,tsx}",
      "src/**/__tests__/**/*.test.{ts,tsx}",
      "src/lib/cache/**/*.test.ts",
      "src/app/sw.test.ts",
    ],
    environmentMatchGlobs: [
      ["src/**/__tests__/**/*.test.tsx", "jsdom"],
      ["src/__tests__/offline-integration.test.tsx", "jsdom"],
      ["src/hooks/__tests__/**/*.test.ts", "jsdom"],
    ],
  },
  resolve: {
    alias: {
      "@/": join(__dirname, "src") + "/",
    },
  },
});
