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
  stories: ["../stories/**/*.mdx", "../stories/**/*.stories.@(js|jsx|mjs|ts|tsx)"],
  addons: [
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("@storybook/addon-a11y"),
    getAbsolutePath("@storybook/addon-vitest"),
  ],
  framework: getAbsolutePath("@storybook/react-vite"),
  staticDirs: ["../apps/web/public", "../storybook-public"],

  async viteFinal(config) {
    const { mergeConfig } = await import("vite");

    return mergeConfig(config, {
      // Point PostCSS at the monorepo root so Vite discovers postcss.config.mjs
      // and runs @tailwindcss/postcss. Without this, Tailwind v4 classes in
      // globals.css are never compiled and component styles don't render.
      css: {
        postcss: join(__dirname, ".."),
      },
      // Allow access from any hostname (Tailscale, remote dev boxes, etc.)
      // allowedHosts: true is the boolean "allow all" — the string "all" is
      // treated as a literal hostname and does NOT bypass the check.
      server: {
        host: "0.0.0.0",
        allowedHosts: true,
      },
      resolve: {
        alias: {
          // Deduplicate React to avoid hooks errors
          react: join(__dirname, "../node_modules/react"),
          "react-dom": join(__dirname, "../node_modules/react-dom"),

          // Package aliases
          "@mythxengine/mythx-theme/motion": join(__dirname, "../packages/mythx-theme/src/motion"),
          "@mythxengine/mythx-theme": join(__dirname, "../packages/mythx-theme/src"),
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
