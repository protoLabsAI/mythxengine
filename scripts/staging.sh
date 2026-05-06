#!/usr/bin/env bash
# staging.sh — build and start the local staging stack
#
# Usage:
#   ./scripts/staging.sh                    # web only (http://localhost:3000)
#   ./scripts/staging.sh --profile tunnel   # + Cloudflare tunnel (demo.mythxengine.com)
#   ./scripts/staging.sh --profile imagegen # + imagegen sidecar
#   ./scripts/staging.sh --no-build         # skip docker build (reuse cached image)

set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=".env.staging"
COMPOSE_FILE="docker-compose.staging.yml"

# ── Bootstrap env file ────────────────────────────────────────────────────────
if [[ ! -f "$ENV_FILE" ]]; then
  cp .env.staging.example "$ENV_FILE"
  echo ""
  echo "  Created $ENV_FILE from template."
  echo "  Open it and set PAYLOAD_SECRET + OPENAI_API_KEY, then re-run."
  echo ""
  exit 1
fi

# Warn if still using the placeholder secret
if grep -q "staging-secret-change-me" "$ENV_FILE"; then
  echo "  WARNING: PAYLOAD_SECRET in $ENV_FILE is still the example value."
  echo "  Update it before testing auth-sensitive features."
  echo ""
fi

# ── Detect active profiles ─────────────────────────────────────────────────────
PROFILES=""

# Auto-enable tunnel profile if token is configured
if grep -qE "^CLOUDFLARE_TUNNEL_TOKEN=.+" "$ENV_FILE"; then
  PROFILES="$PROFILES --profile tunnel"
  echo "  Cloudflare Tunnel token found — starting with tunnel profile."
fi

# Pass through any --profile flags from the caller
for arg in "$@"; do
  if [[ "$arg" == "--profile" ]]; then
    # next arg is the profile name — handled below
    :
  fi
done

echo ""
echo "  Stack:  $COMPOSE_FILE"
echo "  Env:    $ENV_FILE"
echo ""

# ── Run ──────────────────────────────────────────────────────────────────────
exec docker compose \
  -f "$COMPOSE_FILE" \
  --env-file "$ENV_FILE" \
  $PROFILES \
  up --build "$@"
