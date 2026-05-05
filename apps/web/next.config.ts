import type { NextConfig } from "next";
import { join } from "path";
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
  // Standalone output bundles the Next.js server + traced deps into
  // .next/standalone/ for the Tauri desktop sidecar (run via Bun).
  // outputFileTracingRoot must point at the monorepo root so that
  // workspace packages (e.g. @mythxengine/storage) are included.
  output: "standalone",
  outputFileTracingRoot: join(__dirname, "../../"),
  typescript: {
    // Type checking is run separately via `pnpm typecheck` for faster builds.
    ignoreBuildErrors: true,
  },
  eslint: {
    // ESLint is run separately via `pnpm lint` for faster builds.
    ignoreDuringBuilds: true,
  },
  serverExternalPackages: [
    "@mythxengine/agents",
    "@mythxengine/storage",
    // @mythxengine/prompts MUST stay external. It uses
    // `fileURLToPath(import.meta.url)` to locate the bundled
    // ./raw/*.md files. If Next bundles the package, that resolution
    // happens at build time and freezes the CI runner path into the
    // route — every prompt load then ENOENTs on the user's machine.
    "@mythxengine/prompts",
    "@langchain/openai",
    "@langchain/core",
    "@langchain/langgraph",
    "web-push",
  ],
};

export default withSerwist(nextConfig);
