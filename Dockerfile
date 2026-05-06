###############################################################################
# MythxEngine — production web image
#
# Stage 1 (builder): installs workspace deps, runs Next.js build, bundles the
#   production WS server (server-prod.ts) with Bun into the standalone dir.
#
# Stage 2 (runner): copies only the self-contained standalone output — lean
#   image, no build tooling, no source.
#
# Build from monorepo root:
#   docker build -t mythxengine-web .
###############################################################################

# ─── Stage 1: builder ────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

# Bun is used to bundle server-prod.ts (see its inline comment for why bun).
RUN apk add --no-cache curl bash && \
    curl -fsSL https://bun.sh/install | bash && \
    ln -sf /root/.bun/bin/bun /usr/local/bin/bun

RUN corepack enable

WORKDIR /app

# ── dep-install layer (cached as long as lockfile + manifests don't change) ──
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY patches/                               patches/
COPY turbo.json tsconfig.base.json postcss.config.mjs ./

# Copy every workspace package.json so pnpm can resolve the graph
COPY packages/types/package.json        packages/types/
COPY packages/engine/package.json       packages/engine/
COPY packages/tools/package.json        packages/tools/
COPY packages/worlds/package.json       packages/worlds/
COPY packages/storage/package.json      packages/storage/
COPY packages/prompts/package.json      packages/prompts/
COPY packages/agents/package.json       packages/agents/
COPY packages/license-kit/package.json  packages/license-kit/
COPY packages/mythx-theme/package.json  packages/mythx-theme/
COPY packages/mcp-server/package.json   packages/mcp-server/
COPY apps/web/package.json              apps/web/
COPY apps/agent/package.json            apps/agent/

# --ignore-scripts skips the postinstall `turbo build --force` — we drive
# the build ourselves below so we can scope it to just what's needed.
RUN pnpm install --frozen-lockfile --ignore-scripts

# ── build ─────────────────────────────────────────────────────────────────────
COPY packages/ packages/
COPY apps/web/  apps/web/

ENV NODE_OPTIONS=--max-old-space-size=4096
RUN pnpm turbo build --filter @mythxengine/web...

# Bundle the production WS server.
# The output MUST live inside the standalone dir because server-prod.ts uses
# import.meta.url to locate server.js (the Next standalone entry point).
RUN bun build apps/web/server-prod.ts \
    --outfile=apps/web/.next/standalone/server-ws.js \
    --external next \
    --external 'next/*' \
    --external '@mythxengine/*' \
    --target node

# Next standalone doesn't copy static/public — do it manually.
RUN cp -r apps/web/.next/static  apps/web/.next/standalone/.next/static && \
    cp -r apps/web/public        apps/web/.next/standalone/public

# ─── Stage 2: runner ─────────────────────────────────────────────────────────
FROM node:22-alpine AS runner

ENV NODE_ENV=production
WORKDIR /app

# Run as non-root for container hardening.
RUN addgroup -S app && adduser -S app -G app

# The standalone directory is self-contained: Next runtime, traced workspace
# packages, and our bundled WS server all live here.
COPY --from=builder --chown=app:app /app/apps/web/.next/standalone ./

USER app

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

CMD ["node", "server-ws.js"]
