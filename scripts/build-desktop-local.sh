#!/usr/bin/env bash
# build-desktop-local.sh — local replica of the CI desktop pipeline.
#
# Mirrors .github/workflows/build-desktop.yml, minus signing/notarizing.
# Produces an unsigned .app for personal testing — won't pass Gatekeeper
# on other machines (right-click → Open the first time).
# Skips the signed updater artifacts (bundle.createUpdaterArtifacts=false), so
# no TAURI_SIGNING_PRIVATE_KEY is needed; CI release builds still emit them.
#
# Usage:
#   ./scripts/build-desktop-local.sh           # release build
#   ./scripts/build-desktop-local.sh --debug   # debug build (faster, larger)
#
# Output:
#   apps/desktop/src-tauri/target/release/bundle/macos/MythX Engine.app
#   apps/desktop/src-tauri/target/release/bundle/dmg/MythX Engine_*.dmg
# (or target/debug/... with --debug)

set -euo pipefail
cd "$(dirname "$0")/.."

REPO_ROOT="$(pwd)"
DEBUG_FLAG=""
TARGET_DIR="release"
if [[ "${1:-}" == "--debug" ]]; then
  DEBUG_FLAG="--debug"
  TARGET_DIR="debug"
fi

WEB="apps/web"
STAGE="apps/desktop/src-tauri/resources/server"
TAR_OUT="apps/desktop/src-tauri/resources/server.tar.gz"

# Pick a Bun binary that matches the host arch — the CI ships a
# universal binary, locally we just need the native one.
case "$(uname -m)" in
  arm64) BUN_BIN="apps/desktop/src-tauri/binaries/bun-aarch64-apple-darwin" ;;
  x86_64) BUN_BIN="apps/desktop/src-tauri/binaries/bun-x86_64-apple-darwin" ;;
  *) echo "Unsupported arch: $(uname -m)"; exit 1 ;;
esac
if [[ ! -x "$BUN_BIN" ]]; then
  echo "::error:: pinned Bun binary not found at $BUN_BIN"
  echo "         expected one of bun-{aarch64,x86_64}-apple-darwin in apps/desktop/src-tauri/binaries/"
  exit 1
fi

# Verify the shipping Bun 1.3.11 pin and owned-pipe lifecycle before packaging.
bash scripts/test-desktop-readiness.sh "$REPO_ROOT/$BUN_BIN"

echo "=== [1/6] Build Next.js standalone server ==="
NEXT_PUBLIC_FEATURE_DEV=true pnpm --filter @mythxengine/web build

echo "=== [2/6] Stage server bundle at $STAGE ==="
rm -rf "$STAGE"
mkdir -p "$STAGE"
cp -R "$WEB/.next/standalone/." "$STAGE/"

NESTED="$STAGE/apps/web"
mkdir -p "$NESTED/.next/static"
cp -R "$WEB/.next/static/." "$NESTED/.next/static/"
mkdir -p "$NESTED/public"
cp -R "$WEB/public/." "$NESTED/public/"

mkdir -p "$STAGE/bundled-packs"
if [[ -d packages/mcp-server/bundled-packs ]]; then
  cp -R packages/mcp-server/bundled-packs/. "$STAGE/bundled-packs/"
fi

# Runtime skills. server-ws.js is bundled into apps/web, so the prompts
# loader resolves skills at <apps/web>/skills; without them the server
# exits at startup ("Skill not found: combat-runner").
mkdir -p "$NESTED/skills"
cp packages/prompts/src/skills/*.md "$NESTED/skills/"

# Image prompt templates. The imagegen loader is bundled too, so main.rs
# points MYTHX_IMAGEGEN_TEMPLATES_DIR here; without them every scene,
# portrait and item image fails with ENOENT once the build tree is gone.
mkdir -p "$STAGE/packages/tools/dist/templates"
cp packages/tools/src/imagegen/templates/*.md "$STAGE/packages/tools/dist/templates/"

cat > "$STAGE/llm-config.json" <<'JSON'
{
  "tiers": {
    "fast": {
      "provider": "openai-compatible",
      "model": "protolabs/fast",
      "baseUrl": "https://api.proto-labs.ai/v1"
    },
    "smart": {
      "provider": "openai-compatible",
      "model": "protolabs/smart",
      "baseUrl": "https://api.proto-labs.ai/v1"
    },
    "creative": {
      "provider": "openai-compatible",
      "model": "protolabs/fast",
      "baseUrl": "https://api.proto-labs.ai/v1"
    }
  },
  "roles": {
    "orchestrator": {
      "provider": "openai-compatible",
      "model": "protolabs/smart",
      "baseUrl": "https://api.proto-labs.ai/v1"
    }
  }
}
JSON

echo "=== [3/6] Bundle server-ws.js with Bun ==="
# Includes the private native/bootstrap helper; do not externalize that module.
"$BUN_BIN" build "$WEB/server-prod.ts" \
  --outfile "$NESTED/server-ws.js" \
  --target=bun \
  --external next \
  --external 'next/*' \
  --external 'better-sqlite3' \
  --external 'sharp' \
  --external 'bun:sqlite'

echo "=== [4/6] Archive server bundle as tar.gz ==="
# COPYFILE_DISABLE stops macOS tar adding AppleDouble ._* files.
COPYFILE_DISABLE=1 tar -C apps/desktop/src-tauri/resources -czf "$TAR_OUT" server
rm -rf "$STAGE"
ls -lh "$TAR_OUT"

echo "=== [5/6] Ensure runtime.env exists ==="
RUNTIME_ENV="apps/desktop/src-tauri/resources/runtime.env"
if [[ ! -f "$RUNTIME_ENV" ]]; then
  echo "# Local build — no Apple secrets, no Langfuse keys" > "$RUNTIME_ENV"
  chmod 600 "$RUNTIME_ENV"
fi

echo "=== [6/6] Run tauri build $DEBUG_FLAG ==="
cd apps/desktop
npx tauri build $DEBUG_FLAG --config '{"bundle":{"createUpdaterArtifacts":false}}'

echo
echo "Done. Output:"
find src-tauri/target/$TARGET_DIR/bundle -name '*.app' -o -name '*.dmg' 2>/dev/null | head -5
