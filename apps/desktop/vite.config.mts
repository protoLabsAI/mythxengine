import { resolve } from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import electron from "vite-plugin-electron/simple";

export default defineConfig(({ command }) => {
  const skipElectron =
    process.env.VITE_SKIP_ELECTRON === "true" || (command === "serve" && process.env.CI === "true");

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(skipElectron
        ? []
        : [
            electron({
              main: {
                entry: "src/main.ts",
                vite: {
                  build: {
                    outDir: "dist-electron",
                    rollupOptions: {
                      external: ["electron", "bufferutil", "utf-8-validate"],
                    },
                  },
                },
              },
              preload: {
                input: "src/preload.ts",
                vite: {
                  build: {
                    outDir: "dist-electron",
                    rollupOptions: {
                      external: ["electron", "bufferutil", "utf-8-validate"],
                    },
                  },
                },
              },
            }),
          ]),
    ],

    resolve: {
      alias: [
        // Shim Next.js imports to react-router-dom equivalents (must come before @/)
        { find: "next/link", replacement: resolve(__dirname, "src/desktop-overrides.tsx") },
        { find: "next/navigation", replacement: resolve(__dirname, "src/desktop-overrides.tsx") },
        { find: "next/image", replacement: resolve(__dirname, "src/desktop-overrides.tsx") },
        // Map @/ to the web app's src/ directory (shared components)
        { find: /^@\/(.*)/, replacement: resolve(__dirname, "../web/src/$1") },
      ],
    },

    build: {
      outDir: "dist",
      rollupOptions: {
        input: {
          main: resolve(__dirname, "index.html"),
          setup: resolve(__dirname, "setup.html"),
        },
        external: [
          "child_process",
          "fs",
          "path",
          "crypto",
          "http",
          "net",
          "os",
          "util",
          "stream",
          "events",
        ],
      },
    },
  };
});
