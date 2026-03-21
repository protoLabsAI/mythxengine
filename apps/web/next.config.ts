import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  globPatterns: ["public/**/*.{woff2,woff,ttf,js,css}", "**/*.html"],
  globIgnores: ["**/*.map", "**/*.json"],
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
};

export default withSerwist(withPayload(nextConfig));
