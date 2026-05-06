#!/usr/bin/env bash
# staging.sh — build and start the local staging stack
#
# Usage:
#   ./scripts/staging.sh                    # web only (http://localhost:3002)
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
  echo "  Open it and set OPENAI_API_KEY and SERVICE_AUTH_TOKEN, then re-run."
  echo ""
  exit 1
fi

# Warn if still using placeholder API key
if grep -q "sk-gateway-your-key-here" "$ENV_FILE"; then
  echo "  WARNING: OPENAI_API_KEY in $ENV_FILE is still the example value."
  echo "  Update it before testing LLM features."
  echo ""
fi

# ── Split args: compose global flags vs subcommand args ───────────────────────
# --profile (and any other global compose flags) must appear BEFORE the
# subcommand ('up'). Parse them out of "$@" so we can position them correctly.
compose_args=()
app_args=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile)
      if [[ $# -lt 2 ]]; then
        echo "  ERROR: --profile requires a value (e.g. --profile tunnel)" >&2
        exit 1
      fi
      compose_args+=("--profile" "$2")
      shift 2
      ;;
    --profile=*)
      compose_args+=("--profile" "${1#--profile=}")
      shift
      ;;
    *)
      app_args+=("$1")
      shift
      ;;
  esac
done

# ── Auto-enable tunnel profile if token is configured ─────────────────────────
if grep -qE "^CLOUDFLARE_TUNNEL_TOKEN=.+" "$ENV_FILE"; then
  # Only add if not already requested
  if ! printf '%s\n' "${compose_args[@]}" | grep -q "^tunnel$"; then
    compose_args+=("--profile" "tunnel")
    echo "  Cloudflare Tunnel token found — enabling tunnel profile."
  fi
fi

echo ""
echo "  Stack:  $COMPOSE_FILE"
echo "  Env:    $ENV_FILE"
[[ ${#compose_args[@]} -gt 0 ]] && echo "  Flags:  ${compose_args[*]}"
echo ""

# ── Run ──────────────────────────────────────────────────────────────────────
# Honour --no-build: pass --build by default, omit it if the flag was given.
build_flag="--build"
filtered_app_args=()
for arg in "${app_args[@]+"${app_args[@]}"}"; do
  if [[ "$arg" == "--no-build" ]]; then
    build_flag=""
  else
    filtered_app_args+=("$arg")
  fi
done

exec docker compose \
  -f "$COMPOSE_FILE" \
  --env-file "$ENV_FILE" \
  "${compose_args[@]}" \
  up ${build_flag} "${filtered_app_args[@]+"${filtered_app_args[@]}"}"
