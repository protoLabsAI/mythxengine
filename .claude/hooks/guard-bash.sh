#!/bin/bash
# Guard against dangerous bash patterns that can break Claude Code sessions.
#
# Rules enforced:
# 1. Never cd into .worktrees/ — if the worktree gets deleted, CWD becomes
#    invalid and posix_spawn fails for ALL subsequent commands (session death).
# 2. Never force push to main or use --admin to bypass branch protection.
# 3. Never push directly to main — all changes go through PRs.
#
# Uses jq to parse stdin JSON and outputs permissionDecision JSON on stdout.

set -euo pipefail

INPUT=$(cat)
if ! COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null); then
  COMMAND=""
fi

# Strip heredoc content to avoid false positives from PR bodies, etc.
STRIPPED=$(echo "$COMMAND" | sed '/<<.*EOF/,/^EOF/d; /<<.*END/,/^END/d')
# Strip quotes from arguments so "cd '.worktrees/foo'" still matches
STRIPPED=$(echo "$STRIPPED" | sed "s/['\"]//g")

# Guard: rm -rf with dangerous targets
if echo "$STRIPPED" | grep -qE 'rm[[:space:]]+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive)[[:space:]]+(/|/[[:space:]]|\*|~[[:space:]]|~$|\.\.[[:space:]]|\.\.$)'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: rm -rf with root, wildcard, home, or parent-directory target is not allowed. Specify a precise path."
    }
  }'
  exit 0
fi

# Guard: rm -rf / (root filesystem wipe, various forms)
if echo "$STRIPPED" | grep -qE 'rm[[:space:]]+((-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[[:space:]]+)+/$'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: rm -rf / is never allowed."
    }
  }'
  exit 0
fi

# Guard: git reset --hard
if echo "$STRIPPED" | grep -qE 'git[[:space:]]+reset[[:space:]]+--hard'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: git reset --hard discards uncommitted changes permanently. Use git stash or git checkout -- <file> for targeted rollbacks."
    }
  }'
  exit 0
fi

# Guard: git clean -f (force-removes untracked files)
if echo "$STRIPPED" | grep -qE 'git[[:space:]]+clean[[:space:]]+.*-[a-zA-Z]*f'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: git clean -f permanently deletes untracked files. Use git clean -n first to preview, or remove files individually."
    }
  }'
  exit 0
fi

# Guard: cd into worktree paths
if echo "$STRIPPED" | grep -qE '(^[[:space:]]*|&&[[:space:]]*|\|\|[[:space:]]*|;[[:space:]]*)cd[[:space:]]+[^ ]*\.worktrees'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: Never cd into worktree directories. If the worktree is deleted while it is your CWD, ALL bash commands fail for the rest of the session. Use absolute paths or git -C <path> instead."
    }
  }'
  exit 0
fi

# Guard: force push to main
if echo "$STRIPPED" | grep -qE 'git[[:space:]]+push[[:space:]].*(-f|--force|--force-with-lease)' && \
   echo "$STRIPPED" | grep -qE 'git[[:space:]]+push[[:space:]].*\b(main|master)\b'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: Never force push to main/master. Create a feature branch and open a PR instead."
    }
  }'
  exit 0
fi

# Guard: git push --force without explicit branch (catches "git push --force origin" etc.)
if echo "$STRIPPED" | grep -qE 'git[[:space:]]+push[[:space:]]+(-f|--force|--force-with-lease)([[:space:]]|$)' && \
   ! echo "$STRIPPED" | grep -qE 'git[[:space:]]+push[[:space:]].*(-f|--force|--force-with-lease)[[:space:]]+[^ ]+[[:space:]]+[^ ]+'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: Force push without specifying a branch is dangerous. Specify the branch explicitly: git push --force origin <branch-name>"
    }
  }'
  exit 0
fi

# Guard: gh pr merge --admin (bypasses branch protection)
if echo "$STRIPPED" | grep -qE 'gh[[:space:]]+pr[[:space:]]+merge[[:space:]].*--admin'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: Never use --admin to bypass branch protection. All PRs must pass required checks before merging."
    }
  }'
  exit 0
fi

# Guard: git push directly to main (non-force, bypasses PR workflow, any remote)
if echo "$STRIPPED" | grep -qE 'git[[:space:]]+push[[:space:]]+([^ ]+[[:space:]]+)?\b(main|master)\b'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "BLOCKED: Never push directly to main. Create a feature branch and open a PR."
    }
  }'
  exit 0
fi

# Allow everything else
exit 0
