import { defineConfig } from "vitest/config";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    name: "storybook",
    include: ["stories/**/*.stories.?(c|m)[jt]s?(x)"],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: "chromium" }],
    },
    setupFiles: [".storybook/vitest.setup.ts"],
  },
  plugins: [
    storybookTest({
      configDir: ".storybook",
      storybookScript: "pnpm run storybook --ci",
    }),
  ],
  resolve: {
    alias: {
      "@mythxengine/mythx-theme/motion": join(__dirname, "packages/mythx-theme/src/motion"),
      "@mythxengine/mythx-theme": join(__dirname, "packages/mythx-theme/src"),
      "@/": join(__dirname, "apps/web/src/"),
    },
  },
});
