import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";
import withSerwistInit from "@serwist/next";

// Custom webpack plugin to prevent Serwist's browser-only sw-entry.js
// from being included in the Node.js server bundle. The sw-entry.js file
// imports @serwist/window which is browser-only and causes SSR prerender failures.
class RemoveSerwistFromServerPlugin {
  apply(compiler: {
    options: { name?: string; entry: unknown };
    hooks: { environment: { tap: (name: string, fn: () => void) => void } };
  }) {
    compiler.hooks.environment.tap("RemoveSerwistFromServerPlugin", () => {
      if (compiler.options.name === "server") {
        const originalEntry = compiler.options.entry;
        compiler.options.entry = async () => {
          const entries = (await (typeof originalEntry === "function"
            ? (originalEntry as () => Promise<Record<string, { import?: string[] }>>)()
            : originalEntry)) as Record<string, { import?: string[] }>;
          for (const key of Object.keys(entries)) {
            if (entries[key]?.import) {
              entries[key].import = entries[key].import!.filter(
                (e: string) => !e.includes("sw-entry") && !e.includes("serwist")
              );
            }
          }
          return entries;
        };
      }
    });
  }
}

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  // globPublicPatterns scans the public/ directory for files to precache
  globPublicPatterns: ["**/*.{woff2,woff,ttf,js,css,html}"],
  // exclude source maps and JSON files from the webpack-generated precache manifest
  exclude: [/\.map$/, /\.json$/],
  cacheOnNavigation: true,
});

const nextConfig: NextConfig = {
  typescript: {
    // Type checking is run separately via `pnpm typecheck` for faster builds.
    // This avoids redundant type checking during `next build`.
    ignoreBuildErrors: true,
  },
  serverExternalPackages: [
    "@rpg-mcp/agents",
    "@langchain/openai",
    "@langchain/core",
    "@langchain/langgraph",
  ],
  webpack(config, { isServer }) {
    if (isServer) {
      config.plugins = config.plugins ?? [];
      config.plugins.push(new RemoveSerwistFromServerPlugin());
    }
    return config;
  },
};

export default withSerwist(withPayload(nextConfig));
