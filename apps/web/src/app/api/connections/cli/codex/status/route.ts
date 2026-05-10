/**
 * GET /api/connections/cli/codex/status
 *
 * Probe local Codex CLI installation + ChatGPT subscription auth.
 * Used by the Settings "Detected CLIs" section so a user can see at a
 * glance whether their Codex login is usable. Detection-only for now;
 * the inference adapter (subprocess `codex exec` with streaming /
 * tool-call mapping) lands in a follow-up PR.
 *
 * Returns:
 *   - `installed`: `codex` binary on PATH
 *   - `version`: from `codex --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if `codex login status` reports "Logged in"
 *   - `method`: `chatgpt | api_key | none` — `chatgpt` indicates the
 *     subscription path (auth.json has tokens), `api_key` indicates
 *     OPENAI_API_KEY was used directly
 *
 * Mirrors the detection-source hierarchy automaker uses
 * (~/dev/automaker/apps/server/src/lib/codex-auth.ts).
 */

import { execFileSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { NextResponse } from "next/server";

type AuthMethod = "chatgpt" | "api_key" | "none";

interface CodexCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: AuthMethod;
}

function findCodexBinary(): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const out = execFileSync(cmd, ["codex"], {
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

function readCodexVersion(binaryPath: string): string | null {
  try {
    const out = execFileSync(binaryPath, ["--version"], {
      encoding: "utf-8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // Output looks like `codex-cli 0.115.0`.
    const match = out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
    return match ? match[1] : out;
  } catch {
    return null;
  }
}

/**
 * Read the Codex CLI auth file directly. Faster than spawning
 * `codex login status` (no subprocess) and gives us the auth_mode
 * discriminator (chatgpt / api_key) for free.
 *
 * Schema (verified locally):
 *   { auth_mode: "chatgpt" | "api_key", OPENAI_API_KEY: string|null,
 *     tokens?: { access_token, refresh_token, ... }, last_refresh }
 */
function readCodexAuthFile(): { mode: AuthMethod } {
  const home = process.env.HOME || homedir();
  const authPath = join(home, ".codex", "auth.json");
  if (!existsSync(authPath)) return { mode: "none" };

  try {
    const raw = readFileSync(authPath, "utf-8");
    const parsed = JSON.parse(raw) as {
      auth_mode?: string;
      OPENAI_API_KEY?: string | null;
      tokens?: { access_token?: string };
    };

    // ChatGPT subscription path requires a usable access token in
    // tokens. An auth_mode of "chatgpt" with no token is a stale file
    // (e.g. user revoked the session) — report none, not chatgpt.
    if (parsed.auth_mode === "chatgpt" && parsed.tokens?.access_token) {
      return { mode: "chatgpt" };
    }
    if (parsed.OPENAI_API_KEY) {
      return { mode: "api_key" };
    }
    return { mode: "none" };
  } catch {
    // Malformed JSON / unreadable file — treat as unauthenticated
    // rather than crashing the probe. Real failures show up via the
    // CLI install check; auth.json being broken is recoverable
    // ("re-run `codex login`").
    return { mode: "none" };
  }
}

export async function GET() {
  const path = findCodexBinary();
  const installed = path !== null;
  const version = path ? readCodexVersion(path) : null;
  const auth = readCodexAuthFile();
  // ENV API key wins as last-resort source if auth.json is missing
  // — mirrors the resolver order automaker uses.
  const method: AuthMethod =
    auth.mode !== "none" ? auth.mode : process.env.OPENAI_API_KEY ? "api_key" : "none";

  const status: CodexCliStatus = {
    installed,
    version,
    path,
    authenticated: method !== "none",
    method,
  };
  return NextResponse.json(status);
}
