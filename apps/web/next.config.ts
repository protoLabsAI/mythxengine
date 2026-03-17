import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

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

export default withPayload(nextConfig);
