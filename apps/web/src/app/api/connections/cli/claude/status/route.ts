/**
 * GET /api/connections/cli/claude/status
 *
 * One-shot probe of the user's local Claude Code CLI installation +
 * authentication state. Used by the Settings "Detected CLIs" section
 * and the first-run onboarding wizard so we can offer a one-click
 * "Use my Claude Pro subscription" path without making the user
 * understand what an OAuth source is.
 *
 * Returns:
 *   - `installed`: `claude` binary is on PATH
 *   - `version`: from `claude --version`, when installed
 *   - `path`: absolute path to the binary, when installed
 *   - `authenticated`: true if at least one OAuth source holds a usable token
 *   - `method`: which source the token would come from
 *     (`credentials_file` | `keychain` | `env` | `none`)
 *
 * Never returns the token itself. The Settings UI flips a status badge
 * based on `authenticated`; actual inference uses the existing
 * connections-resolver path that re-reads the source at request time.
 *
 * Mirrors the detection-source hierarchy automaker uses
 * (~/dev/automaker/apps/server/src/routes/setup/get-claude-status.ts).
 */

import { execFileSync } from "child_process";
import { NextResponse } from "next/server";
import { probeAnthropicOAuthSources } from "@mythxengine/agents/config";

type AuthMethod = "credentials_file" | "keychain" | "env" | "none";

interface ClaudeCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: AuthMethod;
}

/**
 * Locate the `claude` binary by shelling out to `which` (POSIX) /
 * `where` (Windows). Returns null when not on PATH; doesn't fall
 * back to platform-specific install paths yet — that's a Phase-5
 * concern for the cross-platform install wizard.
 */
function findClaudeBinary(): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const out = execFileSync(cmd, ["claude"], {
      encoding: "utf-8",
      timeout: 2000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    // `where` on Windows can return multiple lines; take the first.
    const first = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function readClaudeVersion(binaryPath: string): string | null {
  try {
    const out = execFileSync(binaryPath, ["--version"], {
      encoding: "utf-8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // Output looks like `1.2.3 (Claude Code)` — pluck the leading semver.
    const match = out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
    return match ? match[1] : out;
  } catch {
    return null;
  }
}

function pickAuthMethod(): { authenticated: boolean; method: AuthMethod } {
  // ANTHROPIC_API_KEY in env trumps everything per the resolver order.
  if (process.env.ANTHROPIC_API_KEY) {
    return { authenticated: true, method: "env" };
  }
  const probe = probeAnthropicOAuthSources();
  if (probe.credentialsFile) return { authenticated: true, method: "credentials_file" };
  if (probe.keychain) return { authenticated: true, method: "keychain" };
  return { authenticated: false, method: "none" };
}

export async function GET() {
  const path = findClaudeBinary();
  const installed = path !== null;
  const version = path ? readClaudeVersion(path) : null;
  const auth = pickAuthMethod();

  const status: ClaudeCliStatus = {
    installed,
    version,
    path,
    ...auth,
  };
  return NextResponse.json(status);
}
