/**
 * AI Provider
 *
 * Creates a model instance for use with Vercel AI SDK.
 * Supports Anthropic and OpenAI-compatible providers via llm-config.json.
 * Credential chain (Anthropic): env var → Claude CLI OAuth file → Keychain → error
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { execSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

// Import config resolution from agents package
import {
  resolveTierConfig,
  resolveModelForRole,
  isRPGAgentRole,
  type ResolvedModel,
} from "@mythxengine/agents/config";
import { getRuntimeApiKey, getRuntimeModel, getRuntimeBaseUrl } from "@/server/credentials";

/** Default model for gameplay chat */
const DEFAULT_MODEL = "claude-sonnet-4-6";

let loggedProvider = false;

/**
 * Resolve Anthropic API credentials using a fallback chain:
 * 1. ANTHROPIC_API_KEY environment variable
 * 2. Claude CLI OAuth credentials file (~/.claude/.credentials.json)
 * 3. ANTHROPIC_AUTH_TOKEN environment variable (OAuth token)
 * 4. macOS Keychain
 */
function resolveAnthropicCredentials(): { apiKey: string } | { authToken: string } {
  if (process.env.ANTHROPIC_API_KEY) {
    return { apiKey: process.env.ANTHROPIC_API_KEY };
  }

  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);
    if (creds.claudeAiOauth?.accessToken) {
      return { authToken: creds.claudeAiOauth.accessToken };
    }
  } catch {
    // continue
  }

  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return { authToken: process.env.ANTHROPIC_AUTH_TOKEN };
  }

  if (process.platform === "darwin") {
    try {
      const raw = execSync('security find-generic-password -s "Claude Code-credentials" -w', {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      const creds = JSON.parse(raw);
      if (creds.claudeAiOauth?.accessToken) {
        return { authToken: creds.claudeAiOauth.accessToken };
      }
    } catch {
      // Keychain entry not found
    }
  }

  throw new Error(
    "No Anthropic credentials found. Set ANTHROPIC_API_KEY, install Claude CLI, or set ANTHROPIC_AUTH_TOKEN."
  );
}

/**
 * Resolve API key for OpenAI-compatible providers.
 * Priority: runtime (user settings) → role env → tier env → OPENAI_API_KEY
 */
function resolveOpenAIKey(role?: string, tier?: string): string {
  const runtimeKey = getRuntimeApiKey();
  if (runtimeKey) return runtimeKey;
  if (role) {
    const roleKey = process.env[`RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}`];
    if (roleKey) return roleKey;
  }
  if (tier) {
    const tierKey = process.env[`RPG_LLM_API_KEY_${tier.toUpperCase()}`];
    if (tierKey) return tierKey;
  }
  return process.env.OPENAI_API_KEY || "sk-no-key-required";
}

/**
 * Get a model instance using the config-driven provider resolution.
 *
 * Routes through the new Connections layer (user-managed providers + per-tier
 * and per-role assignment) when a known RPG role is passed; falls through to
 * the legacy llm-config.json path for unknown roles or when no connections
 * config is found. See docs/llm-connections-redesign.md.
 *
 * @param modelId - Override model ID (bypasses config resolution for model, but still uses provider from config)
 * @param role - Agent role for config-driven tier resolution (e.g., "orchestrator", "player-researcher")
 * @returns A LanguageModelV1 instance for use with streamText/generateText
 */
export function getModel(modelId?: string, role?: string) {
  // Prefer the new connections layer when the role is one we recognize.
  if (role && isRPGAgentRole(role)) {
    const resolved = resolveModelForRole(role, { modelId });
    const finalModel = modelId || getRuntimeModel() || resolved.modelId;
    return buildVercelProvider(resolved, finalModel, role);
  }

  // Legacy path — used when caller passes no role (deprecated entry points)
  // or a role string the connections layer doesn't know about.
  const tierConfig = resolveTierConfig(role ?? "orchestrator", "smart");
  const finalModel = modelId || getRuntimeModel() || tierConfig.model || DEFAULT_MODEL;

  // The user's settings UI can override the gateway URL. When set, we
  // always go through the OpenAI-compatible client — that's the shape
  // the proto-labs gateway and any user-supplied gateway will speak.
  const runtimeBaseUrl = getRuntimeBaseUrl();
  const effectiveBaseUrl = runtimeBaseUrl || tierConfig.baseUrl;
  const useOpenAICompatible = tierConfig.provider === "openai-compatible" || !!runtimeBaseUrl;

  if (useOpenAICompatible) {
    const apiKey = resolveOpenAIKey(role);
    if (!loggedProvider) {
      console.log(
        `[ai-provider] openai-compatible | base=${effectiveBaseUrl ?? "(none)"} | model=${finalModel} | role=${role ?? "default"}`
      );
      loggedProvider = true;
    }
    const openai = createOpenAI({
      apiKey,
      baseURL: effectiveBaseUrl,
      headers: tierConfig.headers,
    });
    // `openai(modelId)` defaults to the new Responses API (`/v1/responses`),
    // which is stateful and reformats tool-call history in a way our litellm
    // proxy rejects on the second step ("Missing corresponding tool call for
    // tool response message"). Use `openai.chat()` to hit `/v1/chat/completions`,
    // which preserves the canonical assistant-tool_calls → tool-result message
    // shape the proxy expects. Found while smoke-testing #276 — first chat turn
    // worked, second (with a tool result in history) failed all 3 retries +
    // gemini-pro fallback.
    return openai.chat(finalModel);
  }

  // Default: Anthropic
  const creds = resolveAnthropicCredentials();
  const anthropic =
    "apiKey" in creds
      ? createAnthropic({
          apiKey: creds.apiKey,
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
          headers: tierConfig.headers,
        })
      : createAnthropic({
          authToken: creds.authToken,
          headers: { "anthropic-beta": "oauth-2025-04-20", ...tierConfig.headers },
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
        });

  return anthropic(finalModel);
}

/**
 * Build a Vercel AI SDK provider from a ResolvedModel.
 *
 * Auth precedence (highest first):
 *   1. Connection-supplied credential (user-configured in settings)
 *   2. Runtime API key from /api/config/credentials (legacy override)
 *   3. Existing env/OAuth/keychain fallback chain
 */
function buildVercelProvider(resolved: ResolvedModel, modelId: string, role: string) {
  const runtimeKey = getRuntimeApiKey();

  if (resolved.providerKind === "openai-compatible") {
    const apiKey =
      (resolved.auth.type === "apiKey" ? resolved.auth.value : undefined) ||
      runtimeKey ||
      resolveOpenAIKey(role);
    const openai = createOpenAI({
      apiKey,
      baseURL: resolved.baseUrl,
      headers: resolved.headers,
    });
    // See note above on why we force .chat() instead of the Responses API.
    return openai.chat(modelId);
  }

  // Anthropic — apiKey or oauthToken
  if (resolved.auth.type === "oauthToken") {
    const anthropic = createAnthropic({
      authToken: resolved.auth.value,
      headers: { "anthropic-beta": "oauth-2025-04-20", ...resolved.headers },
      ...(resolved.baseUrl ? { baseURL: resolved.baseUrl } : {}),
    });
    return anthropic(modelId);
  }

  if (resolved.auth.type === "apiKey") {
    const anthropic = createAnthropic({
      apiKey: resolved.auth.value,
      headers: resolved.headers,
      ...(resolved.baseUrl ? { baseURL: resolved.baseUrl } : {}),
    });
    return anthropic(modelId);
  }

  // auth.type === "none" — fall back to legacy env/OAuth chain
  const creds = resolveAnthropicCredentials();
  const anthropic =
    "apiKey" in creds
      ? createAnthropic({
          apiKey: creds.apiKey,
          ...(resolved.baseUrl ? { baseURL: resolved.baseUrl } : {}),
          headers: resolved.headers,
        })
      : createAnthropic({
          authToken: creds.authToken,
          headers: { "anthropic-beta": "oauth-2025-04-20", ...resolved.headers },
          ...(resolved.baseUrl ? { baseURL: resolved.baseUrl } : {}),
        });
  return anthropic(modelId);
}

/** @deprecated Use getModel() instead */
export function getAnthropicModel(modelId?: string) {
  return getModel(modelId);
}
