import { dirname, join } from "path";
import { fileURLToPath } from "url";

import type { StorybookConfig } from "@storybook/react-vite";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Get absolute path for addon resolution
 */
function getAbsolutePath(value: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}

const config: StorybookConfig = {
  stories: [
    "../stories/**/*.mdx",
    "../stories/**/*.stories.@(js|jsx|mjs|ts|tsx)",
  ],
  addons: [
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("@storybook/addon-a11y"),
    getAbsolutePath("@storybook/addon-vitest")
  ],
  framework: getAbsolutePath("@storybook/react-vite"),
  staticDirs: ["../apps/web/public", "../storybook-public"],

  async viteFinal(config) {
    const { mergeConfig } = await import("vite");

    return mergeConfig(config, {
      resolve: {
        alias: {
          // Deduplicate React to avoid hooks errors
          react: join(__dirname, "../node_modules/react"),
          "react-dom": join(__dirname, "../node_modules/react-dom"),

          // Package aliases
          "@rpg-mcp/mythx-theme/motion": join(__dirname, "../packages/mythx-theme/src/motion"),
          "@rpg-mcp/mythx-theme": join(__dirname, "../packages/mythx-theme/src"),
          "@/": join(__dirname, "../apps/web/src/"),
        },
      },
      esbuild: {
        // Use automatic JSX runtime so we don't need "import React" in every file
        jsx: "automatic",
      },
    });
  },

  typescript: {
    reactDocgen: "react-docgen-typescript",
  },
};

export default config;
