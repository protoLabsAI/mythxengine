/**
 * Shared CLI-probe primitives. Each `probeXCli()` is the single
 * source of truth for "is this CLI installed and authed on this
 * machine"; the per-CLI route handlers and the parallel scan
 * endpoint both call into here so we keep one detection-source
 * hierarchy per CLI.
 *
 * All probes are best-effort and never throw — failures collapse to
 * the "not installed" / "not authenticated" branch so the UI always
 * has something to render.
 */

import { execFileSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { probeAnthropicOAuthSources } from "@mythxengine/agents/config";

// ─── Types ──────────────────────────────────────────────────────────────────

// Note: we deliberately do NOT include the resolved binary path in
// the response shape. The UI never used it, and exposing it leaked
// host filesystem details (usernames, home-directory layout) to the
// client. The path is still resolved server-side to drive the
// version probe; it just doesn't escape the server.

export type ClaudeAuthMethod = "credentials_file" | "keychain" | "env" | "none";
export interface ClaudeCliStatus {
  installed: boolean;
  version: string | null;
  authenticated: boolean;
  method: ClaudeAuthMethod;
}

export type CodexAuthMethod = "chatgpt" | "api_key" | "none";
export interface CodexCliStatus {
  installed: boolean;
  version: string | null;
  authenticated: boolean;
  method: CodexAuthMethod;
}

export type GeminiAuthMethod = "oauth" | "api_key" | "none";
export interface GeminiCliStatus {
  installed: boolean;
  version: string | null;
  authenticated: boolean;
  method: GeminiAuthMethod;
}

export interface OpenCodeCliStatus {
  installed: boolean;
  version: string | null;
  authenticated: boolean;
  providers: string[];
}

// ─── Shared helpers ─────────────────────────────────────────────────────────

/**
 * Locate a CLI by shelling out to `which` (POSIX) / `where` (Windows).
 * Returns null when not on PATH; doesn't fall back to platform-specific
 * install paths — that's a Phase-5 concern for the cross-platform
 * install wizard.
 */
function findBinary(name: string): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const out = execFileSync(cmd, [name], {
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

/**
 * Pluck the leading semver from `<binary> --version` output. CLI
 * version strings are inconsistent — some prepend the binary name,
 * some are bare — so a regex is more reliable than column splitting.
 */
function readSemverFromVersionFlag(binaryPath: string): string | null {
  try {
    const out = execFileSync(binaryPath, ["--version"], {
      encoding: "utf-8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const match = out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/);
    return match ? match[1] : out;
  } catch {
    return null;
  }
}

function homeJoin(...parts: string[]): string {
  return join(process.env.HOME || homedir(), ...parts);
}

// ─── Per-CLI auth resolution ────────────────────────────────────────────────

function pickClaudeAuth(): { authenticated: boolean; method: ClaudeAuthMethod } {
  // ANTHROPIC_API_KEY in env trumps everything per the resolver order.
  if (process.env.ANTHROPIC_API_KEY) {
    return { authenticated: true, method: "env" };
  }
  const probe = probeAnthropicOAuthSources();
  if (probe.credentialsFile) return { authenticated: true, method: "credentials_file" };
  if (probe.keychain) return { authenticated: true, method: "keychain" };
  return { authenticated: false, method: "none" };
}

/**
 * Read ~/.codex/auth.json. Schema (verified locally):
 *   { auth_mode: "chatgpt" | "api_key", OPENAI_API_KEY: string|null,
 *     tokens?: { access_token, refresh_token, ... } }
 *
 * A `chatgpt` auth_mode with no token is a stale file (e.g. revoked
 * session) — report `none`, not `chatgpt`.
 */
function readCodexAuthFile(): CodexAuthMethod {
  const authPath = homeJoin(".codex", "auth.json");
  if (!existsSync(authPath)) return "none";
  try {
    const parsed = JSON.parse(readFileSync(authPath, "utf-8")) as {
      auth_mode?: string;
      OPENAI_API_KEY?: string | null;
      tokens?: { access_token?: string };
    };
    if (parsed.auth_mode === "chatgpt" && parsed.tokens?.access_token) return "chatgpt";
    if (parsed.OPENAI_API_KEY) return "api_key";
    return "none";
  } catch {
    return "none";
  }
}

/**
 * Read ~/.gemini/oauth_creds.json. Presence of access_token OR
 * refresh_token is sufficient — refresh_token can mint a new
 * access_token, so an expired one shouldn't read as signed-out.
 */
function readGeminiAuthFile(): boolean {
  const credsPath = homeJoin(".gemini", "oauth_creds.json");
  if (!existsSync(credsPath)) return false;
  try {
    const parsed = JSON.parse(readFileSync(credsPath, "utf-8")) as {
      access_token?: string;
      refresh_token?: string;
    };
    return Boolean(parsed.access_token || parsed.refresh_token);
  } catch {
    return false;
  }
}

/**
 * Read ~/.local/share/opencode/auth.json. The file is lazily created
 * on first `opencode auth login`, so missing-file is the unauthed
 * state, not an error. We don't trust per-provider value shapes —
 * just surface the list of top-level keys so the UI can render
 * "via anthropic + openai" without us having to interpret each
 * provider's token format.
 */
function readOpenCodeAuthFile(): string[] {
  const authPath = homeJoin(".local", "share", "opencode", "auth.json");
  if (!existsSync(authPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(authPath, "utf-8")) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return [];
    return Object.keys(parsed).filter((k) => parsed[k] != null);
  } catch {
    return [];
  }
}

// ─── Public probes ──────────────────────────────────────────────────────────

// `authenticated` is gated on `installed` for every probe. An env
// API key alone (e.g. OPENAI_API_KEY without the codex binary) is
// not a usable subscription path for this endpoint — the row is
// describing the CLI, and a key without its CLI is just a key. This
// avoids the impossible-state payload `{installed: false,
// authenticated: true}` that any consumer trusting `authenticated`
// independently of `installed` would mishandle.

export async function probeClaudeCli(): Promise<ClaudeCliStatus> {
  const path = findBinary("claude");
  const installed = path !== null;
  const version = path ? readSemverFromVersionFlag(path) : null;
  const auth = pickClaudeAuth();
  return {
    installed,
    version,
    authenticated: installed && auth.authenticated,
    method: installed ? auth.method : "none",
  };
}

export async function probeCodexCli(): Promise<CodexCliStatus> {
  const path = findBinary("codex");
  const installed = path !== null;
  const version = path ? readSemverFromVersionFlag(path) : null;
  const fileMode = readCodexAuthFile();
  // ENV API key wins as last-resort source if auth.json is missing
  // — mirrors the resolver order automaker uses.
  const rawMethod: CodexAuthMethod =
    fileMode !== "none" ? fileMode : process.env.OPENAI_API_KEY ? "api_key" : "none";
  const method = installed ? rawMethod : "none";
  return { installed, version, authenticated: installed && method !== "none", method };
}

export async function probeGeminiCli(): Promise<GeminiCliStatus> {
  const path = findBinary("gemini");
  const installed = path !== null;
  const version = path ? readSemverFromVersionFlag(path) : null;
  const hasOAuth = readGeminiAuthFile();
  // GEMINI_API_KEY is the Gemini-CLI-specific env var; GOOGLE_API_KEY
  // is the generic Google-AI Studio variable. Either is a valid signal.
  const rawMethod: GeminiAuthMethod = hasOAuth
    ? "oauth"
    : process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
      ? "api_key"
      : "none";
  const method = installed ? rawMethod : "none";
  return { installed, version, authenticated: installed && method !== "none", method };
}

export async function probeOpenCodeCli(): Promise<OpenCodeCliStatus> {
  const path = findBinary("opencode");
  const installed = path !== null;
  const version = path ? readSemverFromVersionFlag(path) : null;
  const providers = installed ? readOpenCodeAuthFile() : [];
  return { installed, version, authenticated: installed && providers.length > 0, providers };
}
