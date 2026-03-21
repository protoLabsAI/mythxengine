import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";
import withSerwistInit from "@serwist/next";

// The service worker is compiled by a dedicated post-build script (scripts/build-sw.mjs)
// that runs esbuild + manifest injection after `next build` completes. This avoids
// the InjectManifest webpack child-compilation causing module-ID instability in the
// Next.js parent compilation (a known incompatibility between @serwist/next 10 and
// Next.js 15's RSC client-reference system).
const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: true,
});

const nextConfig: NextConfig = {
  typescript: {
    // Type checking is run separately via `pnpm typecheck` for faster builds.
    ignoreBuildErrors: true,
  },
  eslint: {
    // ESLint is run separately via `pnpm lint` for faster builds.
    ignoreDuringBuilds: true,
  },
  serverExternalPackages: [
    "@rpg-mcp/agents",
    "@langchain/openai",
    "@langchain/core",
    "@langchain/langgraph",
    "web-push",
  ],
};

export default withSerwist(withPayload(nextConfig));
