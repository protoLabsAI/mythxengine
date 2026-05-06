/**
 * AI Provider — Vercel AI SDK wrapper.
 *
 * Single entry point: `getModel(modelId, role)`. Delegates ALL config
 * resolution (provider, modelId, baseUrl, headers, credentials) to the
 * connections resolver in @mythxengine/agents/config. This file only
 * knows how to translate a `ResolvedModel` into a Vercel AI SDK provider
 * instance — no parallel fallback chains, no hardcoded defaults.
 *
 * If the resolver can't produce a usable model+credential, getModel throws.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";

import { resolveModelForRole, type ResolvedModel } from "@mythxengine/agents/config";
import { isRPGAgentRole, type RPGAgentRole } from "@mythxengine/types";
import { getRuntimeApiKey } from "@/server/credentials";

/**
 * Get a model instance for the given role.
 *
 * @param modelId - Optional override; pinned over the resolver's choice.
 * @param role    - Required RPG agent role (e.g. "orchestrator").
 *                  Throws if missing or not in the role enum — no silent
 *                  defaulting to a tier or model.
 */
export function getModel(modelId: string | undefined, role: RPGAgentRole) {
  if (!isRPGAgentRole(role)) {
    throw new Error(
      `[ai-provider] getModel called with unknown role "${role}". ` +
        `Pass a role from @mythxengine/agents/config RPG_AGENT_ROLES.`
    );
  }

  // The resolver already applies the user's tier/role assignment, so we
  // honor an explicit `modelId` arg (highest priority) and otherwise trust
  // the resolved choice. The legacy `getRuntimeModel()` global override
  // would collapse every role onto the same model — silently breaking the
  // tier/role assignment UI for anyone with a leftover runtime model set.
  const resolved = resolveModelForRole(role, { modelId });
  const finalModel = modelId || resolved.modelId;
  return buildVercelProvider(resolved, finalModel, role);
}

/**
 * Build a Vercel AI SDK provider from a ResolvedModel.
 *
 * Credential precedence:
 *   1. resolved.auth — set by the resolver (Connection apiKey, OAuth token,
 *      or env-var fallback for legacy/default sources)
 *   2. Runtime API key from `/api/config/credentials` (deprecated override
 *      pattern; kept until the P2 settings UI is wired up)
 *
 * If neither produces a credential, throws.
 */
function buildVercelProvider(resolved: ResolvedModel, modelId: string, role: RPGAgentRole) {
  const runtimeKey = getRuntimeApiKey();

  if (resolved.providerKind === "openai-compatible") {
    const apiKey =
      (resolved.auth.type === "apiKey" ? resolved.auth.value : undefined) || runtimeKey;
    if (!apiKey) {
      throw new Error(
        `[ai-provider] No API key for openai-compatible provider on role "${role}" ` +
          `(source: ${resolved.source}). Configure a Connection in settings ` +
          `or set OPENAI_API_KEY / RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}.`
      );
    }
    const openai = createOpenAI({
      apiKey,
      baseURL: resolved.baseUrl,
      headers: resolved.headers,
    });
    // openai(modelId) defaults to the new Responses API (/v1/responses), which
    // is stateful and reformats tool-call history in a way our litellm proxy
    // rejects on the second step. Force .chat() to hit /v1/chat/completions
    // and preserve the canonical assistant-tool_calls → tool-result shape.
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

  // resolved.auth.type === "apiKey" or "none"
  // Connection apiKey wins; runtimeKey from /api/config/credentials is the
  // deprecated override that lets a single user-entered key cover both
  // openai-compatible and Anthropic until the P2 settings UI replaces it.
  const anthropicKey =
    (resolved.auth.type === "apiKey" ? resolved.auth.value : undefined) || runtimeKey;
  if (!anthropicKey) {
    throw new Error(
      `[ai-provider] No Anthropic credential for role "${role}" (source: ${resolved.source}). ` +
        `Configure a Connection in settings, set ANTHROPIC_API_KEY, install Claude CLI, ` +
        `or set ANTHROPIC_AUTH_TOKEN.`
    );
  }
  const anthropic = createAnthropic({
    apiKey: anthropicKey,
    headers: resolved.headers,
    ...(resolved.baseUrl ? { baseURL: resolved.baseUrl } : {}),
  });
  return anthropic(modelId);
}
