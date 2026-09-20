import { dirname, join } from "path";
import { fileURLToPath } from "url";

import type { StorybookConfig } from "@storybook/react-vite";

const __dirname = dirname(fileURLToPath(import.meta.url));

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
  staticDirs: [
    "../storybook-public",
    // globals.css (pulled in by stories/storybook.css) loads the pixel fonts from
    // /fonts. Only the fonts — the web app's sw.js and manifest stay out.
    { from: "../apps/web/public/fonts", to: "/fonts" },
  ],

  async viteFinal(config) {
    const { mergeConfig } = await import("vite");
    const { default: tailwindVite } = await import("@tailwindcss/vite");

    return mergeConfig(config, {
      plugins: [tailwindVite()],
      define: {
        "process.env.NODE_ENV": JSON.stringify("development"),
      },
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

          // Resolve @mythxengine/glyphkit to source for HMR while developing in this monorepo.
          "@mythxengine/glyphkit/motion": join(__dirname, "../packages/mythx-theme/src/motion"),
          "@mythxengine/glyphkit": join(__dirname, "../packages/mythx-theme/src"),

          // apps/web's own path alias, so shell and play-surface stories can
          // import the real components instead of re-implementing them.
          // The trailing slash is load-bearing: a bare "@" key would also
          // prefix-match "@mythxengine/*" and hijack the aliases above.
          "@/": join(__dirname, "../apps/web/src") + "/",
        },
      },
      esbuild: {
        jsx: "automatic",
      },
    });
  },

  typescript: {
    reactDocgen: "react-docgen-typescript",
  },
};

export default config;
