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
      // Load @tailwindcss/postcss explicitly — the package lives in apps/web's
      // node_modules, not the root, so relying on Vite's auto-discovery of
      // postcss.config.mjs fails silently. Importing it directly here ensures
      // Tailwind v4 processes globals.css and emits CSS for all utility classes.
      css: {
        postcss: {
          plugins: [(await import("@tailwindcss/postcss")).default()],
        },
      },
      // Bind to all interfaces so Tailscale / remote dev boxes can reach the
      // preview. allowedHosts is gated behind an env var: set
      // STORYBOOK_ALLOW_ALL_HOSTS=true to open to any hostname (e.g. CI or a
      // dev box accessed by Tailscale DNS name). Without it, only localhost
      // and explicit hostnames listed in STORYBOOK_HOSTS (comma-separated)
      // are allowed — safer default for shared networks.
      server: {
        host: "0.0.0.0",
        allowedHosts:
          process.env.STORYBOOK_ALLOW_ALL_HOSTS === "true"
            ? true
            : process.env.STORYBOOK_HOSTS
              ? process.env.STORYBOOK_HOSTS.split(",").map((h) => h.trim())
              : ["localhost"],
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
