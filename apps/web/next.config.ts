import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@copilotkit/runtime"],
  typescript: {
    // Type checking is run separately via `pnpm typecheck` for faster builds.
    // This avoids redundant type checking during `next build`.
    ignoreBuildErrors: true,
  },
};

export default withPayload(nextConfig);
