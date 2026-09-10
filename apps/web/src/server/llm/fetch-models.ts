/**
 * Fetch a model list from an LLM provider, given a Connection draft.
 *
 * Per-kind handlers:
 * - anthropic         → GET https://api.anthropic.com/v1/models (x-api-key)
 * - anthropic-oauth   → GET https://api.anthropic.com/v1/models (Bearer +
 *                       anthropic-beta), credential resolved from Claude CLI
 *                       creds file or macOS Keychain
 * - openai-compatible → GET ${baseUrl}/models with Bearer; tries baseUrl as-is
 *                       then `${baseUrl}/v1/models`, `${baseUrl}/api/v1/models`,
 *                       `${baseUrl}/openai/v1/models` (AionUi-style auto-fix)
 *
 * Returns just the model id list and a best-effort capabilities map. The
 * caller decides what to persist on the Connection.
 */

import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { ConnectionKind, ModelCapability, OAuthSource } from "@mythxengine/agents/config";
import { detectCapabilitiesForList } from "./capabilities";

export interface FetchModelsRequest {
  kind: ConnectionKind;
  baseUrl?: string;
  apiKey?: string;
  oauthSource?: OAuthSource;
}

export interface FetchModelsResult {
  models: string[];
  capabilities: Record<string, ModelCapability[]>;
  /**
   * The base URL that the SDK should hit for inference, derived from
   * the URL that successfully returned models. For openai-compatible
   * connections this can differ from the user's input — if the user
   * pastes `https://gateway.example` and discovery succeeds at
   * `https://gateway.example/v1/models`, `resolvedBaseUrl` is
   * `https://gateway.example/v1`. The OpenAI SDK appends `/chat/
   * completions` itself, so saving the user's bare host would route
   * inference to the wrong path. For anthropic and anthropic-oauth
   * the value mirrors the input baseUrl (no path suffix needed —
   * the Anthropic SDK has its own conventions).
   */
  resolvedBaseUrl?: string;
}

export class FetchModelsError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "FetchModelsError";
  }
}

const FETCH_TIMEOUT_MS = 8_000;

export async function fetchModelsForConnection(
  req: FetchModelsRequest
): Promise<FetchModelsResult> {
  switch (req.kind) {
    case "anthropic":
      return fetchAnthropicModels(req.apiKey, req.baseUrl);
    case "anthropic-oauth":
      return fetchAnthropicOAuthModels(req.oauthSource, req.baseUrl);
    case "openai-compatible":
      return fetchOpenAICompatibleModels(req.baseUrl, req.apiKey);
  }
}

// ---------------------------------------------------------------------------
// anthropic (API key)
// ---------------------------------------------------------------------------

async function fetchAnthropicModels(
  apiKey: string | undefined,
  baseUrl: string | undefined
): Promise<FetchModelsResult> {
  if (!apiKey) {
    throw new FetchModelsError("Missing apiKey for anthropic connection", 400);
  }
  const root = (baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
  const result = await fetchAnthropicShape(`${root}/v1/models`, {
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
  });
  // Anthropic SDK has its own path convention; saving the host root is fine.
  return { ...result, resolvedBaseUrl: root };
}

// ---------------------------------------------------------------------------
// anthropic-oauth
// ---------------------------------------------------------------------------

async function fetchAnthropicOAuthModels(
  source: OAuthSource | undefined,
  baseUrl: string | undefined
): Promise<FetchModelsResult> {
  const token = resolveAnthropicOAuth(source);
  if (!token) {
    throw new FetchModelsError(
      "No Anthropic OAuth credential found (checked Claude CLI credentials file and macOS Keychain)",
      404
    );
  }
  const root = (baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
  const result = await fetchAnthropicShape(`${root}/v1/models`, {
    Authorization: `Bearer ${token}`,
    "anthropic-beta": "oauth-2025-04-20",
    "anthropic-version": "2023-06-01",
  });
  return { ...result, resolvedBaseUrl: root };
}

/**
 * Read the Claude subscription OAuth token (CLI credentials, then macOS
 * Keychain). Exported so the health probe uses the same lookup this module
 * does rather than adding another copy of it.
 */
export function resolveAnthropicOAuth(source?: OAuthSource): string | null {
  if (!source || source === "claude-cli") {
    try {
      const credPath = join(homedir(), ".claude", ".credentials.json");
      if (existsSync(credPath)) {
        const raw = readFileSync(credPath, "utf-8");
        const creds = JSON.parse(raw);
        if (creds.claudeAiOauth?.accessToken) {
          return creds.claudeAiOauth.accessToken;
        }
      }
    } catch {
      // continue
    }
  }
  if ((!source || source === "keychain") && process.platform === "darwin") {
    try {
      const raw = execSync('security find-generic-password -s "Claude Code-credentials" -w', {
        encoding: "utf-8",
        timeout: 5_000,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      const creds = JSON.parse(raw);
      if (creds.claudeAiOauth?.accessToken) {
        return creds.claudeAiOauth.accessToken;
      }
    } catch {
      // not found
    }
  }
  return null;
}

async function fetchAnthropicShape(
  url: string,
  headers: Record<string, string>
): Promise<FetchModelsResult> {
  // Wrap transport errors the same way the openai-compatible branch does
  // so the route handler can map upstream status (504 timeout / 502 other)
  // instead of falling through to a generic 500.
  let res: Response;
  try {
    res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new FetchModelsError(`Timed out fetching ${url}`, 504);
    }
    throw new FetchModelsError(
      `Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`,
      502
    );
  }
  if (!res.ok) {
    throw new FetchModelsError(
      `Anthropic ${url} returned ${res.status}`,
      mapUpstreamStatus(res.status)
    );
  }
  try {
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    const models = (data.data ?? []).map((m) => m.id).filter(Boolean);
    return { models, capabilities: detectCapabilitiesForList(models) };
  } catch (err) {
    throw new FetchModelsError(
      `Invalid JSON from ${url}: ${err instanceof Error ? err.message : String(err)}`,
      502
    );
  }
}

// ---------------------------------------------------------------------------
// openai-compatible (with /v1 auto-fix)
// ---------------------------------------------------------------------------

async function fetchOpenAICompatibleModels(
  baseUrl: string | undefined,
  apiKey: string | undefined
): Promise<FetchModelsResult> {
  if (!baseUrl) {
    throw new FetchModelsError("Missing baseUrl for openai-compatible connection", 400);
  }
  const trimmed = baseUrl.replace(/\/+$/, "");
  // Try the URL as-given first; many gateways already include /v1. If that
  // 404s, try common path conventions before giving up.
  const candidates = [
    `${trimmed}/models`,
    `${trimmed}/v1/models`,
    `${trimmed}/api/v1/models`,
    `${trimmed}/openai/v1/models`,
  ];
  // Dedupe in case baseUrl already ends in /v1, /api/v1, etc.
  const seen = new Set<string>();
  const unique = candidates.filter((u) => (seen.has(u) ? false : (seen.add(u), true)));

  const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

  let lastStatus = 0;
  for (const url of unique) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ id: string }> };
        const models = (data.data ?? []).map((m) => m.id).filter(Boolean);
        // The SDK appends `/chat/completions` etc. to whatever baseURL it
        // gets, so we have to give it the URL whose `/models` path was the
        // success — not the user's input. Strip the `/models` suffix off
        // the winning candidate to get the SDK base.
        const resolvedBaseUrl = url.replace(/\/models$/, "");
        return {
          models,
          capabilities: detectCapabilitiesForList(models),
          resolvedBaseUrl,
        };
      }
      // 404/405 → keep trying alternate paths. Anything else is fatal
      // (auth, network, gateway error) — bail with that status.
      if (res.status !== 404 && res.status !== 405) {
        throw new FetchModelsError(`${url} returned ${res.status}`, mapUpstreamStatus(res.status));
      }
      lastStatus = res.status;
    } catch (err) {
      if (err instanceof FetchModelsError) throw err;
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new FetchModelsError(`Timed out fetching ${url}`, 504);
      }
      throw new FetchModelsError(
        `Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`,
        502
      );
    }
  }

  throw new FetchModelsError(
    `No /models endpoint found at ${baseUrl} (last status: ${lastStatus})`,
    404
  );
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function mapUpstreamStatus(status: number): number {
  if (status === 401 || status === 403) return status;
  if (status === 404) return 404;
  if (status === 429) return 429;
  if (status >= 500) return 502;
  return 502;
}
