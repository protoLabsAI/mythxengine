/**
 * GET /api/connections/cli/gemini/status
 *
 * Probe local Gemini CLI installation + Google account auth.
 * Used by the Settings "Detected CLIs" section so a user can see at a
 * glance whether their Google login is usable. Detection-only for now;
 * the inference adapter (OAuth-token path against Google's Code Assist
 * / Gemini for Google Workspace backend, which differs from the
 * `@google/generative-ai` API-key SDK) lands in a follow-up PR.
 *
 * Returns:
 *   - `installed`: `gemini` binary on PATH
 *   - `version`: from `gemini --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if a usable OAuth token or API key is found
 *   - `method`: `oauth | api_key | none` — `oauth` indicates the
 *     Google-account login path (`~/.gemini/oauth_creds.json`),
 *     `api_key` indicates GEMINI_API_KEY / GOOGLE_API_KEY was set
 *
 * Mirrors the detection-source hierarchy automaker uses for its
 * Google-CLI probes.
 */

import { execFileSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { NextResponse } from "next/server";

type AuthMethod = "oauth" | "api_key" | "none";

interface GeminiCliStatus {
  installed: boolean;
  version: string | null;
  path: string | null;
  authenticated: boolean;
  method: AuthMethod;
}

function findGeminiBinary(): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const out = execFileSync(cmd, ["gemini"], {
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

function readGeminiVersion(binaryPath: string): string | null {
  try {
    const out = execFileSync(binaryPath, ["--version"], {
      encoding: "utf-8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // Output is the bare semver, e.g. `0.41.2`.
    const match = out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
    return match ? match[1] : out;
  } catch {
    return null;
  }
}

/**
 * Read the Gemini CLI OAuth credentials file directly. Same rationale
 * as the Codex probe: avoids spawning a second subprocess and lets us
 * detect token presence without trusting CLI output formatting.
 *
 * Schema (verified locally against gemini-cli 0.41.x):
 *   { access_token, refresh_token, scope, token_type, id_token,
 *     expiry_date }
 *
 * Presence of either access_token or refresh_token is sufficient to
 * report "authenticated" — even an expired access_token is usable
 * because the CLI / future adapter can refresh it via refresh_token.
 */
function readGeminiAuthFile(): { mode: AuthMethod } {
  const home = process.env.HOME || homedir();
  const credsPath = join(home, ".gemini", "oauth_creds.json");
  if (!existsSync(credsPath)) return { mode: "none" };

  try {
    const raw = readFileSync(credsPath, "utf-8");
    const parsed = JSON.parse(raw) as {
      access_token?: string;
      refresh_token?: string;
    };
    if (parsed.access_token || parsed.refresh_token) {
      return { mode: "oauth" };
    }
    return { mode: "none" };
  } catch {
    // Malformed JSON / unreadable file — treat as unauthenticated
    // rather than crashing the probe ("re-run `gemini` to re-auth").
    return { mode: "none" };
  }
}

export async function GET() {
  const path = findGeminiBinary();
  const installed = path !== null;
  const version = path ? readGeminiVersion(path) : null;
  const auth = readGeminiAuthFile();
  // Env-key paths win as a last resort if no OAuth file is present.
  // GEMINI_API_KEY is the Gemini-CLI-specific name; GOOGLE_API_KEY is
  // the generic Google-AI Studio variable. Either is a valid signal
  // that the user has a usable key on this machine.
  const method: AuthMethod =
    auth.mode !== "none"
      ? auth.mode
      : process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
        ? "api_key"
        : "none";

  const status: GeminiCliStatus = {
    installed,
    version,
    path,
    authenticated: method !== "none",
    method,
  };
  return NextResponse.json(status);
}
