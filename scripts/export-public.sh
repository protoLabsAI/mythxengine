#!/usr/bin/env bash
#
# export-public.sh — one-way export of the public MCP subset to
# protoLabsAI/mythx-mcp (docs/public-repo-extraction-plan.md §4).
#
# The export is allowlist rsync + template overlay + gates. No git history
# ever leaves the private repo (§1.4 — history contains live secrets).
#
# Usage:
#   scripts/export-public.sh --dry-run-only [target-dir]
#       Build the export tree in target-dir (default: a fresh temp dir),
#       run every gate against it, and stop. Nothing is cloned, committed,
#       or pushed.
#
#   scripts/export-public.sh [--repo URL] [target-dir]
#       Sync mode: clone the public repo into target-dir, replace its
#       contents with the export, run every gate, then commit
#       "sync: export from private@<sha>". Pushing is NEVER automatic —
#       the push command is printed at the end.
#
#   Re-runs converge: a target-dir produced by an earlier run of this
#   script (detected by the overlay's root package.json) is rebuilt from
#   scratch — everything but .git is wiped before the export, so the output
#   is a pure function of the current private tree. Any other non-empty
#   target-dir is refused.
#
#   Optional flags:
#     --smoke     After the gates pass, run scripts/smoke-npm-tarball.mjs
#                 from inside the export output (proves the public tree can
#                 pack + install + serve the npm tarball), then
#                 scripts/build-mcpb.mjs --skip-pack (proves the .mcpb
#                 bundle staging release.yml runs — pack, extract, dev-dep
#                 strip, npm install --omit=dev — succeeds).
#     --repo URL  Public repo URL for sync mode
#                 (default: git@github.com:protoLabsAI/mythx-mcp.git).
#
# Gates (all mandatory, any failure exits nonzero BEFORE any commit step):
#   (a) rsync + overlay completeness sentinel
#   (b) pnpm install && build && test && lint && typecheck in the output
#       (a superset of the public repo's ci.yml, so a passing export can't
#       land red on public CI)
#   (c) gitleaks detect --source <output> --no-git
#   (d) leak greps over the output tree (see LEAK_TOKENS + allowlists below)
#   (e) file-level invariants (docs/ allowlisted to the two public docs, no
#       apps/, no automaker, marketplace at root, prompts trimmed, license
#       packages absent, ...)
#
# Grep-gate allowlist (gate d) — every allowance documented:
#
#   Substring allowlist (applies to the proto-labs/api.proto/protolabs
#   tokens; a matched line passes only if removing these exact substrings
#   removes the match):
#     - "protoLabsAI/mythx-mcp"   — the public repo slug itself
#     - "github.com/protoLabsAI"  — public repo URLs
#     - "io.github.protolabsai"   — MCP Registry namespace / npm mcpName
#     - "io.github.protoLabsAI"   — canonical-case form (the registry matches
#                                    the org case exactly; 0.2.1+ uses this)
#     - "protoLabs Studio"        — the LICENSE copyright holder
#
#   Per-file allowlist (token -> files where matches are known-benign;
#   matches for that token anywhere else still fail):
#     - langfuse/langchain — comment-only mentions and dependency-injection
#       docs; none of these files import langfuse or @langchain (enforced
#       separately by the import-level and package.json hard checks below):
#         packages/types/src/llm-roles.ts            (comment)
#         packages/types/src/index.ts                (comment)
#         packages/types/src/tools/shared.ts         (comment)
#         packages/storage/src/sqlite/schema.ts      (SQL comment)
#         packages/tools/src/adapters/langgraph-adapter.ts
#             (DI docs + createLangChainTool name; takes the tool factory
#              as a parameter, no static @langchain import)
#         packages/tools/src/adapters/index.ts       (re-export of the above)
#         packages/tools/src/skills/load-skill.ts    (comment)
#         packages/prompts/src/__tests__/skills-entry.test.ts
#             (guard test asserting the ABSENCE of langfuse in dist)
#     - GATEWAY — generic lowercase "gateway" prose only:
#         packages/tools/src/imagegen/pixelgen-client.ts
#             (comments describing the OpenAI-images "gateway path"; the
#              URL comes from IMAGE_API_URL env, nothing hardcoded)
#
#   Hard checks with NO allowlist (fail on any match):
#     - actual langfuse/@langchain import/require statements in any
#       .ts/.js in the output
#     - "langfuse"/"langchain" in any package.json in the output
set -euo pipefail

# --------------------------------------------------------------------------
# Arguments
# --------------------------------------------------------------------------
DRY_RUN_ONLY=0
RUN_SMOKE=0
TARGET=""
PUBLIC_REPO_URL="${PUBLIC_REPO_URL:-git@github.com:protoLabsAI/mythx-mcp.git}"

usage() {
  # Print the header comment block (line 2 through the line before the
  # first non-comment line) — robust to the header growing or shrinking.
  sed -n '2,/^[^#]/p' "${BASH_SOURCE[0]}" | sed -e '$d' -e 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run-only)
      DRY_RUN_ONLY=1
      shift
      ;;
    --smoke)
      RUN_SMOKE=1
      shift
      ;;
    --repo)
      [[ $# -ge 2 ]] || {
        echo "--repo requires a URL" >&2
        exit 2
      }
      PUBLIC_REPO_URL="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    -*)
      echo "unknown flag: $1" >&2
      usage
      exit 2
      ;;
    *)
      if [[ -n "$TARGET" ]]; then
        echo "unexpected extra argument: $1" >&2
        exit 2
      fi
      TARGET="$1"
      shift
      ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OVERLAY_DIR="$REPO_ROOT/scripts/export-public"
PRIVATE_SHA="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"
GITLEAKS_BIN="${GITLEAKS_BIN:-gitleaks}"

if [[ ! -d "$OVERLAY_DIR" ]]; then
  echo "overlay dir missing: $OVERLAY_DIR" >&2
  exit 1
fi

# A directory produced by an earlier run is safe to rebuild in place: the
# overlay's root package.json ("name": "mythx-mcp") is the sentinel. Anything
# else non-empty is refused — we never wipe a directory we didn't create.
is_previous_export() {
  [[ -f "$1/package.json" ]] && grep -qF '"name": "mythx-mcp"' "$1/package.json"
}

REUSE_TARGET=0
if [[ -z "$TARGET" ]]; then
  TARGET="$(mktemp -d "${TMPDIR:-/tmp}/mythx-export.XXXXXX")"
else
  if [[ -e "$TARGET" && -n "$(ls -A "$TARGET" 2>/dev/null)" ]]; then
    if is_previous_export "$TARGET"; then
      REUSE_TARGET=1
    else
      echo "target dir exists, is not empty, and is not a previous export output: $TARGET" >&2
      echo "refusing to overwrite — pass a fresh/empty directory, or a directory" >&2
      echo "produced by an earlier run of this script (those are rebuilt in place)" >&2
      exit 1
    fi
  fi
  mkdir -p "$TARGET"
fi
TARGET="$(cd "$TARGET" && pwd)"

echo "private repo : $REPO_ROOT @ $PRIVATE_SHA"
echo "export target: $TARGET"
if [[ "$DRY_RUN_ONLY" == "1" ]]; then
  echo "mode         : dry-run-only (no clone, no commit, no push)"
else
  echo "mode         : sync ($PUBLIC_REPO_URL)"
fi
if [[ "$REUSE_TARGET" == "1" ]]; then
  echo "target reuse : previous export output — rebuilt from scratch"
fi

# --------------------------------------------------------------------------
# Gate bookkeeping
# --------------------------------------------------------------------------
GATE_SUMMARY=()

print_summary() {
  echo ""
  echo "================ export gate summary ================"
  local line
  for line in "${GATE_SUMMARY[@]}"; do
    echo "  $line"
  done
  echo "====================================================="
}

run_gate() {
  local name="$1"
  shift
  echo ""
  echo "=== GATE: $name"
  if "$@"; then
    GATE_SUMMARY+=("PASS  $name")
  else
    GATE_SUMMARY+=("FAIL  $name")
    print_summary
    {
      echo ""
      echo "export aborted: gate '$name' failed (no commit was made)"
      echo "the failing tree is left for inspection at: $TARGET"
      echo "fix the cause in the private repo (or the overlay), then re-run —"
      echo "re-exporting into the same directory rebuilds it from scratch"
    } >&2
    exit 1
  fi
}

# --------------------------------------------------------------------------
# Prepare the target worktree. Every path below starts the export from an
# empty tree (plus .git in sync mode) — fresh mirror semantics: files that
# stopped being exported disappear, and re-runs converge.
# --------------------------------------------------------------------------
wipe_target_worktree() {
  find "$TARGET" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
}

if [[ "$DRY_RUN_ONLY" == "0" ]]; then
  if [[ "$REUSE_TARGET" == "1" ]]; then
    if [[ ! -d "$TARGET/.git" ]]; then
      echo "target is a previous dry-run output (no .git): $TARGET" >&2
      echo "sync mode needs its own clone — pass a fresh directory," >&2
      echo "or re-run with --dry-run-only to rebuild this one" >&2
      exit 1
    fi
    existing_origin="$(git -C "$TARGET" remote get-url origin)"
    if [[ "$existing_origin" != "$PUBLIC_REPO_URL" ]]; then
      echo "existing clone's origin does not match the repo URL:" >&2
      echo "  clone origin: $existing_origin" >&2
      echo "  requested   : $PUBLIC_REPO_URL" >&2
      echo "pass a fresh directory, or the matching --repo URL" >&2
      exit 1
    fi
    echo ""
    echo "=== reusing existing clone (resetting to origin/main — local-only commits are discarded)"
    git -C "$TARGET" fetch origin
    if ! git -C "$TARGET" reset --hard origin/main; then
      echo "could not reset the existing clone to origin/main — delete $TARGET and re-run" >&2
      exit 1
    fi
  else
    echo ""
    echo "=== cloning $PUBLIC_REPO_URL"
    # Full clone (not --depth 1): the printed push command must work, and many
    # servers reject pushes from shallow clones. The public repo has fresh,
    # small history, so this is cheap.
    git clone "$PUBLIC_REPO_URL" "$TARGET"
  fi
fi
wipe_target_worktree

# --------------------------------------------------------------------------
# (a) Allowlist rsync + overlay
# --------------------------------------------------------------------------
export_tree() {
  # NOTE: run_gate invokes this inside an `if`, where `set -e` is suppressed
  # for the whole call tree (bash semantics) — hence the explicit
  # `|| return 1` on every step.

  # Vendored packages, whole (extraction plan §1.1). Excludes are build /
  # runtime artifacts only — the sources ship as-is.
  local common_excludes=(
    --exclude dist
    --exclude node_modules
    --exclude .turbo
    --exclude "*.tsbuildinfo"
    --exclude coverage
    --exclude test-results
    --exclude ".env*"
    --exclude "*.log"
  )
  local pkg
  for pkg in types engine worlds rulebook storage tools mcp-server; do
    rsync -a --delete "${common_excludes[@]}" \
      "$REPO_ROOT/packages/$pkg/" "$TARGET/packages/$pkg/" || return 1
  done

  # prompts — skills-only subset (extraction plan §1.2). Explicit file list,
  # nothing else leaves the private repo (langfuse-executor.ts, index.ts,
  # types.ts, generated/, raw/, scripts/, langfuse tests all stay private).
  # package.json / tsup.config.ts come from the overlay.
  rm -rf "$TARGET/packages/prompts" || return 1
  mkdir -p "$TARGET/packages/prompts/src/__tests__" || return 1
  cp "$REPO_ROOT/packages/prompts/src/skills.ts" "$TARGET/packages/prompts/src/" || return 1
  rsync -a --delete "$REPO_ROOT/packages/prompts/src/skills/" \
    "$TARGET/packages/prompts/src/skills/" || return 1
  cp "$REPO_ROOT/packages/prompts/src/__tests__/skills.test.ts" \
    "$REPO_ROOT/packages/prompts/src/__tests__/skills-entry.test.ts" \
    "$TARGET/packages/prompts/src/__tests__/" || return 1
  cp "$REPO_ROOT/packages/prompts/tsconfig.json" \
    "$REPO_ROOT/packages/prompts/vitest.config.ts" \
    "$TARGET/packages/prompts/" || return 1

  # Plugin relocation rule (extraction plan §2.1): the CONTENTS of plugins/
  # move to the public repo root, so .claude-plugin/ (marketplace.json) and
  # world-builder/ land as root siblings and the marketplace's
  # `"source": "./world-builder"` resolves unchanged. The source string is
  # never rewritten. plugins/automaker is internal and never ships.
  local entry name
  for entry in "$REPO_ROOT/plugins"/.claude-plugin "$REPO_ROOT/plugins"/*/; do
    name="$(basename "$entry")"
    if [[ "$name" == "automaker" ]]; then
      continue
    fi
    rsync -a --delete "${entry%/}/" "$TARGET/$name/" || return 1
  done

  # Root files copied verbatim from the private repo (all generic).
  cp "$REPO_ROOT/tsconfig.base.json" "$TARGET/" || return 1
  cp "$REPO_ROOT/.prettierrc" "$TARGET/" || return 1
  cp "$REPO_ROOT/.prettierignore" "$TARGET/" || return 1
  mkdir -p "$TARGET/scripts" || return 1
  cp "$REPO_ROOT/scripts/smoke-npm-tarball.mjs" "$TARGET/scripts/" || return 1

  # Template overlay — public-repo-only files (root package.json, README,
  # LICENSE, CI workflows, trimmed prompts package, build-mcpb, ...).
  rsync -a "$OVERLAY_DIR/" "$TARGET/" || return 1

  # Overlay sentinel: the public root package.json must have won.
  grep -qF '"name": "mythx-mcp"' "$TARGET/package.json"
}

run_gate "(a) rsync + overlay" export_tree

# --------------------------------------------------------------------------
# (b) The export output must install, build, test, lint, and typecheck on
# its own — a superset of the public ci.yml steps, so a passing export
# cannot land red on public CI.
# --------------------------------------------------------------------------
gate_install() { (cd "$TARGET" && pnpm install); }
gate_build() { (cd "$TARGET" && pnpm build); }
gate_test() { (cd "$TARGET" && pnpm test); }
gate_lint() { (cd "$TARGET" && pnpm lint); }
gate_typecheck() { (cd "$TARGET" && pnpm typecheck); }

run_gate "(b1) pnpm install" gate_install
run_gate "(b2) pnpm build" gate_build
run_gate "(b3) pnpm test" gate_test
run_gate "(b4) pnpm lint" gate_lint
run_gate "(b5) pnpm typecheck" gate_typecheck

# --------------------------------------------------------------------------
# (b6) Generate docs/RULEBOOK.md from the freshly-built rulebook package.
# Runs after the build (dist/ present) and before the leak/invariant gates so
# the generated file is scanned like any other. The generator ships in the
# overlay (scripts/gen-rulebook-md.mjs), so public contributors can rerun it;
# here it keeps the committed rulebook doc in lockstep with the source on
# every export. docs/engine.md arrives via the overlay rsync in export_tree.
# --------------------------------------------------------------------------
gate_gen_rulebook() { (cd "$TARGET" && node scripts/gen-rulebook-md.mjs); }

run_gate "(b6) generate docs/RULEBOOK.md" gate_gen_rulebook

# --------------------------------------------------------------------------
# (c) gitleaks over the output. The exported .gitleaks.toml allowlists
# node_modules/dist/.turbo/lockfile paths (uncommitted artifacts) and
# doubles as the public repo's day-one scanning config (plan §1.4).
# --------------------------------------------------------------------------
gate_gitleaks() {
  if ! command -v "$GITLEAKS_BIN" >/dev/null 2>&1; then
    echo "gitleaks not found (set GITLEAKS_BIN or install it) — gate is mandatory" >&2
    return 1
  fi
  "$GITLEAKS_BIN" detect --source "$TARGET" --no-git \
    --config "$TARGET/.gitleaks.toml" --redact
}

run_gate "(c) gitleaks" gate_gitleaks

# --------------------------------------------------------------------------
# (d) Leak greps (allowlists documented in the header comment).
# --------------------------------------------------------------------------
LEAK_TOKENS=(
  "proto-labs"
  "api.proto"
  "protolabs"
  "orbis"
  "langfuse"
  "langchain"
  "license-kit"
  "license-store"
  "OPENAI_API_KEY"
  "GATEWAY"
  "cc34120a"
)

scrub_allowed_substrings() {
  sed \
    -e 's|protoLabsAI/mythx-mcp||g' \
    -e 's|github\.com/protoLabsAI||g' \
    -e 's|io\.github\.protolabsai||g' \
    -e 's|io\.github\.protoLabsAI||g' \
    -e 's|protoLabs Studio||g'
}

allowed_file_for_token() {
  local token="$1" rel="$2"
  case "$token" in
    langfuse | langchain)
      case "$rel" in
        packages/types/src/llm-roles.ts | \
          packages/types/src/index.ts | \
          packages/types/src/tools/shared.ts | \
          packages/storage/src/sqlite/schema.ts | \
          packages/tools/src/adapters/langgraph-adapter.ts | \
          packages/tools/src/adapters/index.ts | \
          packages/tools/src/skills/load-skill.ts | \
          packages/prompts/src/__tests__/skills-entry.test.ts)
          return 0
          ;;
      esac
      ;;
    GATEWAY)
      case "$rel" in
        packages/tools/src/imagegen/pixelgen-client.ts)
          return 0
          ;;
      esac
      ;;
  esac
  return 1
}

gate_leak_greps() {
  local violations=0 token matches line file rel scrubbed
  local grep_excludes=(
    --exclude-dir=node_modules
    --exclude-dir=.git
    --exclude-dir=dist
    --exclude-dir=.turbo
  )

  for token in "${LEAK_TOKENS[@]}"; do
    matches="$(grep -rIniF "${grep_excludes[@]}" -e "$token" "$TARGET" || true)"
    [[ -z "$matches" ]] && continue
    while IFS= read -r line; do
      [[ -z "$line" ]] && continue
      file="${line%%:*}"
      rel="${file#"$TARGET"/}"
      if allowed_file_for_token "$token" "$rel"; then
        continue
      fi
      scrubbed="$(scrub_allowed_substrings <<<"$line")"
      if ! grep -qiF -e "$token" <<<"$scrubbed"; then
        continue
      fi
      echo "LEAK [$token] $rel: ${line#*:}"
      violations=$((violations + 1))
    done <<<"$matches"
  done

  # Hard checks — no allowlist. The per-file langfuse/langchain allowances
  # above are comment-level only; real imports or dependencies always fail.
  # Comment lines (leading `*` or `//` after the file:line: prefix) are
  # filtered so JSDoc usage examples don't trip it — an actual import
  # statement can never start with a comment marker.
  local import_hits
  import_hits="$(
    grep -rEn \
      --include='*.ts' --include='*.mts' --include='*.js' --include='*.mjs' \
      --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.turbo \
      "(from ['\"]|require\(['\"])(langfuse|@langchain)" "$TARGET" |
      grep -vE '^[^:]*:[0-9]+:[[:space:]]*(\*|//)' || true
  )"
  if [[ -n "$import_hits" ]]; then
    echo "$import_hits"
    echo "LEAK: langfuse/@langchain import found in the export output"
    violations=$((violations + 1))
  fi
  if grep -rn --include=package.json --exclude-dir=node_modules \
    -e langfuse -e langchain "$TARGET"; then
    echo "LEAK: langfuse/langchain referenced in a package.json"
    violations=$((violations + 1))
  fi

  if [[ "$violations" -gt 0 ]]; then
    echo "leak grep found $violations violation(s)" >&2
    return 1
  fi
  echo "leak greps clean (${#LEAK_TOKENS[@]} tokens + import/package.json hard checks)"
}

run_gate "(d) leak greps" gate_leak_greps

# --------------------------------------------------------------------------
# (e) File-level invariants
# --------------------------------------------------------------------------
gate_invariants() {
  local failures=0

  assert() {
    local desc="$1"
    shift
    if "$@"; then
      echo "  ok: $desc"
    else
      echo "  INVARIANT FAILED: $desc" >&2
      failures=$((failures + 1))
    fi
  }

  # Invoked indirectly through assert's "$@" — shellcheck can't see that.
  # shellcheck disable=SC2329
  not_exists() { [[ ! -e "$1" ]]; }

  # The public docs/ is an allowlist, not the private docs/ tree. Only the two
  # public docs may appear (engine.md from the overlay, RULEBOOK.md generated
  # in gate b6) — so if a private docs/ file were ever wired in by mistake, it
  # would add an entry here and fail the gate instead of leaking.
  # shellcheck disable=SC2329
  docs_is_allowlisted_only() {
    local f name
    for f in "$TARGET/docs"/* "$TARGET/docs"/.[!.]*; do
      [[ -e "$f" ]] || continue
      name="$(basename "$f")"
      case "$name" in
        RULEBOOK.md | engine.md) ;;
        *)
          echo "    unexpected entry in docs/: $name" >&2
          return 1
          ;;
      esac
    done
    return 0
  }

  assert "docs/ present" test -d "$TARGET/docs"
  assert "docs/RULEBOOK.md generated" test -f "$TARGET/docs/RULEBOOK.md"
  assert "docs/engine.md present" test -f "$TARGET/docs/engine.md"
  assert "docs/ contains only the public allowlist" docs_is_allowlisted_only
  assert "no apps/ directory" not_exists "$TARGET/apps"
  assert "no plugins/ directory (contents relocated to root)" not_exists "$TARGET/plugins"
  assert "no automaker anywhere at root" not_exists "$TARGET/automaker"
  assert "marketplace manifest at output root" test -f "$TARGET/.claude-plugin/marketplace.json"
  assert "marketplace source string unrewritten" \
    grep -qF '"source": "./world-builder"' "$TARGET/.claude-plugin/marketplace.json"
  assert "world-builder/ at output root" test -d "$TARGET/world-builder"
  assert "agent-kit/ at output root" test -d "$TARGET/agent-kit"
  assert "agent-kit SYSTEM-PROMPT.md present" test -f "$TARGET/agent-kit/SYSTEM-PROMPT.md"
  assert "agent-kit RECOMMENDATIONS.md present" test -f "$TARGET/agent-kit/RECOMMENDATIONS.md"
  assert "agent-kit README.md present" test -f "$TARGET/agent-kit/README.md"
  assert "LICENSE present" test -f "$TARGET/LICENSE"
  assert "prompts langfuse-executor.ts absent" \
    not_exists "$TARGET/packages/prompts/src/langfuse-executor.ts"
  assert "prompts raw/ absent" not_exists "$TARGET/packages/prompts/src/raw"
  assert "prompts generated/ absent" not_exists "$TARGET/packages/prompts/src/generated"
  assert "prompts index.ts absent" not_exists "$TARGET/packages/prompts/src/index.ts"
  assert "packages/license-store absent" not_exists "$TARGET/packages/license-store"
  assert "packages/license-kit absent" not_exists "$TARGET/packages/license-kit"
  assert "packages/agents absent" not_exists "$TARGET/packages/agents"
  assert "packages/training-export absent" not_exists "$TARGET/packages/training-export"
  assert "bundled packs present" test -f "$TARGET/packages/mcp-server/bundled-packs/manifest.json"
  assert "smoke script present" test -f "$TARGET/scripts/smoke-npm-tarball.mjs"
  assert "build-mcpb script parses" node --check "$TARGET/scripts/build-mcpb.mjs"
  assert "smoke script parses" node --check "$TARGET/scripts/smoke-npm-tarball.mjs"
  assert "CI workflow present" test -f "$TARGET/.github/workflows/ci.yml"
  assert "release workflow present" test -f "$TARGET/.github/workflows/release.yml"
  assert "server.json registry template present" test -f "$TARGET/server.json"
  assert "lockfile generated for public CI" test -f "$TARGET/pnpm-lock.yaml"

  [[ "$failures" -eq 0 ]]
}

run_gate "(e) file invariants" gate_invariants

# --------------------------------------------------------------------------
# Optional: npm-tarball smoke test from inside the export output.
# --------------------------------------------------------------------------
if [[ "$RUN_SMOKE" == "1" ]]; then
  gate_smoke() { (cd "$TARGET" && node scripts/smoke-npm-tarball.mjs); }
  run_gate "(smoke) npm tarball smoke test" gate_smoke

  # Exercise the .mcpb bundle path release.yml depends on: pnpm pack ->
  # extract -> strip devDependencies -> npm install --omit=dev. --skip-pack
  # stops before the npx mcpb download; the staging dir lives in $TMPDIR.
  # This is the gate that catches registry-resolution failures (e.g. the
  # rewritten workspace:* dev deps 404ing), which `node --check` cannot.
  gate_mcpb() { (cd "$TARGET" && node scripts/build-mcpb.mjs --skip-pack); }
  run_gate "(smoke) mcpb bundle staging (build-mcpb --skip-pack)" gate_mcpb
fi

# --------------------------------------------------------------------------
# Commit (sync mode only). Pushing is never automatic.
# --------------------------------------------------------------------------
if [[ "$DRY_RUN_ONLY" == "0" ]]; then
  echo ""
  echo "=== committing"
  git -C "$TARGET" add -A
  if git -C "$TARGET" diff --cached --quiet; then
    echo "no changes vs public HEAD — nothing to commit"
  else
    git -C "$TARGET" commit -m "sync: export from private@${PRIVATE_SHA}"
    git -C "$TARGET" log --oneline -1
  fi
fi

print_summary
echo ""
echo "export output: $TARGET"
if [[ "$DRY_RUN_ONLY" == "1" ]]; then
  echo "dry run only — nothing was cloned, committed, or pushed."
else
  echo "commit created locally. Review it, then push manually:"
  echo ""
  echo "  git -C $TARGET push origin main"
  echo ""
  echo "(pushing is intentionally not automated)"
fi
