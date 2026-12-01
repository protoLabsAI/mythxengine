#!/usr/bin/env bash
# Synthetic owned-child tests only. Never launches Next, Tauri, or a provider.
set -euo pipefail
cd "$(dirname "$0")/.."
desktop_test_bun="${1:?Pass the absolute pinned Bun executable path}"
case "$desktop_test_bun" in
  /*) ;;
  *) echo "Bun fixture runtime must be an absolute path" >&2; exit 1 ;;
esac
test -x "$desktop_test_bun"
if [[ "$("$desktop_test_bun" --version)" != "1.3.11" ]]; then
  echo "Desktop lifecycle checks require the shipping Bun 1.3.11 pin" >&2
  echo "Refresh the architecture-matching sidecar from the official bun-v1.3.11 release before packaging" >&2
  exit 1
fi
desktop_test_node="$(command -v node)"
desktop_test_dir="$(mktemp -d /tmp/mythx-desktop-tests.XXXXXX)"
cleanup() {
  rm -f "$desktop_test_dir/fixture.mjs"
  rmdir "$desktop_test_dir"
}
trap cleanup EXIT
"$desktop_test_bun" build apps/web/src/server/__tests__/desktop-child-fixture.ts \
  --target=node --outfile="$desktop_test_dir/fixture.mjs"
for desktop_test_runtime in "$desktop_test_node" "$desktop_test_bun"; do
  MYTHX_TEST_RUNTIME="$desktop_test_runtime" \
    MYTHX_TEST_FIXTURE="$desktop_test_dir/fixture.mjs" \
    TAURI_CONFIG='{"bundle":{"externalBin":[],"resources":[]}}' \
    cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml owned_server::tests
done
TAURI_CONFIG='{"bundle":{"externalBin":[],"resources":[]}}' \
  cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml native_control::tests
TAURI_CONFIG='{"bundle":{"externalBin":[],"resources":[]}}' \
  cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml tests::skills_dir
