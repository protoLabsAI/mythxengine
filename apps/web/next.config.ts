import type { NextConfig } from "next";
import { readFileSync } from "fs";
import { join } from "path";
import withSerwistInit from "@serwist/next";

/**
 * Resolve the user-facing app version once at build time so the home
 * page label and any "About / Settings" copy can show what's actually
 * installed. Reading the desktop package.json is the canonical source —
 * the prepare-release workflow bumps it in lock-step with
 * tauri.conf.json's version, so this stays correct across release cuts.
 *
 * Falls back to "dev" when the file isn't readable (running in a worktree
 * stripped of apps/desktop, or in unusual CI shapes). Hardcoding a
 * version string here would just reintroduce the bug we're fixing.
 */
function resolveAppVersion(): string {
  try {
    const pkgPath = join(__dirname, "../desktop/package.json");
    const raw = readFileSync(pkgPath, "utf8");
    const pkg = JSON.parse(raw) as { version?: unknown };
    if (typeof pkg.version === "string" && pkg.version.length > 0) {
      return pkg.version;
    }
  } catch {
    // Fallthrough to default
  }
  return "dev";
}

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? resolveAppVersion();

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
  // Inline the resolved app version so client components can read it
  // via `process.env.NEXT_PUBLIC_APP_VERSION`. Setting it here (rather
  // than relying on a shell-set env var only) keeps `pnpm dev` and
  // standalone builds in sync without depending on the workflow file.
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
  },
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
