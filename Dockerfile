###############################################################################
# MythxEngine — production web image
#
# Builds the full monorepo and runs via `bun server.ts` — same as `pnpm start`
# but with Bun as the runtime so bun:sqlite (used by @mythxengine/storage) works.
#
# Larger image than the standalone approach but zero dependency resolution
# complexity: all workspace packages + their deps are already in node_modules.
#
# Build from monorepo root:
#   docker build -t mythxengine-web .
###############################################################################

# ─── Stage 1: builder ────────────────────────────────────────────────────────
# node:22-alpine is sufficient — bun is only needed at runtime (runner stage).
FROM node:22-alpine AS builder

RUN corepack enable

WORKDIR /app

# Copy full monorepo source (.dockerignore excludes node_modules, .next, media, etc.)
COPY . .

# Install workspace deps (--ignore-scripts skips the root postinstall
# "turbo build --force" so we drive the build ourselves)
RUN pnpm install --frozen-lockfile --ignore-scripts

# NEXT_PUBLIC_* vars are inlined at build time — runtime env vars don't apply.
# Accept overrides via build args; defaults match the staging demo target.
ARG NEXT_PUBLIC_FEATURE_CHAT=true
ARG NEXT_PUBLIC_FEATURE_DEV=true
ARG NEXT_PUBLIC_FEATURE_WORLD_GEN=true
ARG NEXT_PUBLIC_FEATURE_MULTIPLAYER=false
ENV NEXT_PUBLIC_FEATURE_CHAT=$NEXT_PUBLIC_FEATURE_CHAT
ENV NEXT_PUBLIC_FEATURE_DEV=$NEXT_PUBLIC_FEATURE_DEV
ENV NEXT_PUBLIC_FEATURE_WORLD_GEN=$NEXT_PUBLIC_FEATURE_WORLD_GEN
ENV NEXT_PUBLIC_FEATURE_MULTIPLAYER=$NEXT_PUBLIC_FEATURE_MULTIPLAYER

# Build web app + all workspace package dependencies
ENV NODE_OPTIONS=--max-old-space-size=4096
RUN pnpm turbo build --filter @mythxengine/web...

# ─── Stage 2: runner ─────────────────────────────────────────────────────────
# oven/bun:1-alpine provides bun:sqlite as a built-in, required by @mythxengine/storage.
# All workspace deps are already resolved in node_modules — no standalone needed.
FROM oven/bun:1-alpine AS runner

ENV NODE_ENV=production
WORKDIR /app

# su-exec lets the entrypoint start as root (to chown the volume mount),
# then drop to a non-root user before exec-ing the server.
RUN apk add --no-cache su-exec && \
    addgroup -S app && adduser -S app -G app

COPY --from=builder --chown=app:app /app ./

# Docker volume mounts happen after image layers, so Dockerfile chown on /data
# is stomped at runtime. The entrypoint runs as root, fixes ownership, then
# drops privileges via su-exec before starting the server.
RUN printf '#!/bin/sh\nset -e\nmkdir -p /data\nchown -R app:app /data\nexec su-exec app "$@"\n' \
    > /usr/local/bin/entrypoint.sh && chmod +x /usr/local/bin/entrypoint.sh

WORKDIR /app/apps/web

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["bun", "server.ts"]
