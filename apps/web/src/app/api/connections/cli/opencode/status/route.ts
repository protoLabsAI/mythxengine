/**
 * GET /api/connections/cli/opencode/status
 *
 * Probe local opencode CLI installation + auth state. opencode is a
 * router that itself fans out to Anthropic/OpenAI/etc. providers, so
 * "authenticated" here means "has at least one provider credential
 * configured", and `providers` lists which ones.
 *
 * Detection-only for now. The inference adapter would spawn
 * `opencode serve` (or use `opencode acp` for Agent Client Protocol)
 * and route through that — bigger lift than the Anthropic OAuth
 * shortcut Claude Code gets — so it lands in a follow-up PR.
 *
 * Returns:
 *   - `installed`: `opencode` binary on PATH
 *   - `version`: from `opencode --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if `~/.local/share/opencode/auth.json`
 *     exists and has at least one provider configured
 *   - `providers`: list of configured provider keys (e.g.
 *     ["anthropic", "openai"]) — empty when unauthenticated
 */

import { execFileSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { NextResponse } from "next/server";

interface OpenCodeCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  providers: string[];
}

function findOpenCodeBinary(): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const out = execFileSync(cmd, ["opencode"], {
      encoding: "utf-8",
      timeout: 2000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const first = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function readOpenCodeVersion(binaryPath: string): string | null {
  try {
    const out = execFileSync(binaryPath, ["--version"], {
      encoding: "utf-8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // Output is the bare semver, e.g. `1.14.46`.
    const match = out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
    return match ? match[1] : out;
  } catch {
    return null;
  }
}

/**
 * Read opencode's credentials file. opencode itself documents this
 * path in `opencode auth list` output. The file is lazily created on
 * first `opencode auth login`, so missing-file is the unauthenticated
 * state, not an error.
 *
 * The schema is provider-keyed (one top-level entry per configured
 * provider). We don't trust the value shape — opencode treats each
 * provider's creds opaquely — so we surface the key list and let the
 * UI render "via Anthropic + OpenAI" without us having to interpret
 * provider-specific token formats.
 */
function readOpenCodeAuthFile(): string[] {
  const home = process.env.HOME || homedir();
  const authPath = join(home, ".local", "share", "opencode", "auth.json");
  if (!existsSync(authPath)) return [];

  try {
    const raw = readFileSync(authPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return [];
    return Object.keys(parsed).filter((k) => parsed[k] != null);
  } catch {
    // Malformed JSON / unreadable file — treat as unauthenticated
    // rather than crashing the probe ("re-run `opencode auth login`").
    return [];
  }
}

export async function GET() {
  const path = findOpenCodeBinary();
  const installed = path !== null;
  const version = path ? readOpenCodeVersion(path) : null;
  const providers = readOpenCodeAuthFile();

  const status: OpenCodeCliStatus = {
    installed,
    version,
    path,
    authenticated: providers.length > 0,
    providers,
  };
  return NextResponse.json(status);
}
