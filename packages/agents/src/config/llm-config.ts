/**
 * LLM Provider Configuration
 *
 * Category-based model selection for RPG agent roles.
 * Inspired by rabbit-hole.io patterns but simplified for RPG use cases.
 *
 * Categories:
 * - fast: Quick responses, low cost (Haiku-class)
 * - smart: Maximum capability (Opus-class)
 * - creative: High creativity, nuanced output (Sonnet with high temp)
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { z } from "zod";
import { resolveModelForRole, type ResolvedModel } from "./connections-resolver.js";
import { isRPGAgentRole } from "./connections-schema.js";

/**
 * Model category determines capability tier
 */
export type RPGModelCategory = "fast" | "smart" | "creative";

/**
 * Agent roles in the RPG system
 * Note: GM Researcher removed - use quick_research/batch_lookup tools instead
 */
export type RPGAgentRole =
  | "orchestrator" // Main GM agent
  | "player-researcher" // Player-safe lookups (no spoilers)
  | "world-generator" // Content creation during world gen
  | "deep-roleplay" // Pivotal NPC moments
  | "ai-player" // AI companion characters
  | "combat-narrator" // Combat description generation
  | "scene-framer"; // Scene opening descriptions

/**
 * Role configuration with category and temperature defaults
 */
interface RoleConfig {
  category: RPGModelCategory;
  temperature: number;
  description: string;
}

/**
 * Default configurations for each agent role
 */
export const RPG_ROLE_DEFAULTS: Record<RPGAgentRole, RoleConfig> = {
  orchestrator: {
    category: "smart",
    temperature: 0.7,
    description: "Main GM narrative generation and session flow",
  },
  "player-researcher": {
    category: "fast",
    temperature: 0.3,
    description: "Player-safe lookups (no spoilers or secrets)",
  },
  "world-generator": {
    category: "creative",
    temperature: 0.8,
    description: "Creative content generation during world building",
  },
  "deep-roleplay": {
    category: "creative",
    temperature: 0.9,
    description: "Pivotal NPC moments requiring dramatic performance",
  },
  "ai-player": {
    category: "smart",
    temperature: 0.6,
    description: "AI companion character decision making",
  },
  "combat-narrator": {
    category: "creative",
    temperature: 0.7,
    description: "Combat action descriptions",
  },
  "scene-framer": {
    category: "creative",
    temperature: 0.75,
    description: "Scene opening descriptions and atmosphere",
  },
};

/**
 * Default model IDs by category
 * Can be overridden via environment variables
 */
export const DEFAULT_MODELS: Record<RPGModelCategory, string> = {
  fast: "claude-haiku-4-5",
  smart: "claude-opus-4-6",
  creative: "claude-sonnet-4-6", // High creativity uses Sonnet with high temperature
};

/**
 * Zod schema for model instantiation options
 */
export const ModelOptionsSchema = z.object({
  /** Explicit model ID override (bypasses category-based selection) */
  modelId: z.string().optional(),
  /** Temperature for generation (0-1) */
  temperature: z.number().min(0).max(1).optional(),
  /** Maximum tokens for response */
  maxTokens: z.number().positive().optional(),
  /** API key override */
  apiKey: z.string().optional(),
});

/**
 * Options for model instantiation
 */
export type ModelOptions = z.infer<typeof ModelOptionsSchema>;

/**
 * Get a configured model instance for a specific agent role
 *
 * Model selection priority (highest to lowest):
 * 1. options.modelId - Explicit model ID override
 * 2. RPG_MODEL_{ROLE}_NAME env var - Role-specific override
 * 3. RPG_MODEL_{CATEGORY} env var - Category override
 * 4. DEFAULT_MODELS[category] - Built-in defaults
 *
 * @param role - The agent role requiring the model
 * @param options - Optional overrides for model, temperature, max tokens, etc.
 * @returns Configured model instance (ChatAnthropic or ChatOpenAI)
 *
 * @example
 * ```typescript
 * const gmModel = getModelForRole("orchestrator");
 * const roleplayModel = getModelForRole("deep-roleplay", { maxTokens: 4096 });
 * const customModel = getModelForRole("ai-player", { modelId: "claude-opus-4-20250514" });
 * ```
 */
/**
 * Internal — single source of truth for both getModelForRole +
 * getModelInfoForRole. Delegates to the connections resolver, which is
 * responsible for credentials, modelId, baseUrl, headers, etc. Keeping
 * one resolver guarantees the LangChain client and Langfuse OTel span
 * metadata always agree.
 */
function resolveRoleModelConfig(role: RPGAgentRole, options?: ModelOptions) {
  if (!isRPGAgentRole(role)) {
    throw new Error(
      `[llm-config] getModelForRole called with unknown role "${role}". ` +
        `Pass a role from RPG_AGENT_ROLES.`
    );
  }
  const validatedOptions = options ? ModelOptionsSchema.parse(options) : undefined;
  const roleConfig = RPG_ROLE_DEFAULTS[role];
  const resolved = resolveModelForRole(role, { modelId: validatedOptions?.modelId });

  const provider: "openai" | "anthropic" =
    resolved.providerKind === "openai-compatible" ? "openai" : "anthropic";

  return { roleConfig, validatedOptions, modelName: resolved.modelId, provider, resolved };
}

export function getModelForRole(role: RPGAgentRole, options?: ModelOptions): BaseChatModel {
  const { roleConfig, validatedOptions, modelName, resolved } = resolveRoleModelConfig(
    role,
    options
  );

  // Merge temperature: options > resolved-tier > role default
  const temperature =
    validatedOptions?.temperature ?? resolved.temperature ?? roleConfig.temperature;

  // Merge maxTokens: options > resolved-tier
  const maxTokens = validatedOptions?.maxTokens ?? resolved.maxTokens;

  return buildLangChainModel(resolved, role, modelName, temperature, maxTokens);
}

function buildLangChainModel(
  resolved: ResolvedModel,
  role: RPGAgentRole,
  modelName: string,
  temperature: number | undefined,
  maxTokens: number | undefined
): BaseChatModel {
  const { providerKind, baseUrl, headers, auth } = resolved;

  if (providerKind === "openai-compatible") {
    if (auth.type !== "apiKey") {
      throw new Error(
        `[llm-config] No API key for openai-compatible provider on role "${role}" ` +
          `(source: ${resolved.source}). Configure a Connection in settings or ` +
          `set OPENAI_API_KEY / RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}.`
      );
    }
    return new ChatOpenAI({
      modelName,
      temperature,
      maxTokens,
      openAIApiKey: auth.value,
      configuration: {
        baseURL: baseUrl,
        defaultHeaders: headers,
      },
    });
  }

  // Anthropic — apiKey or OAuth token
  if (auth.type === "none") {
    throw new Error(
      `[llm-config] No Anthropic credential for role "${role}" (source: ${resolved.source}). ` +
        `Configure a Connection in settings, set ANTHROPIC_API_KEY, install Claude CLI, ` +
        `or set ANTHROPIC_AUTH_TOKEN.`
    );
  }

  // @langchain/anthropic v1.3 doesn't expose `authToken` as a top-level
  // ClientOptions field — only `defaultHeaders` is forwarded reliably to the
  // underlying Anthropic SDK. Bearer-token OAuth therefore goes via the
  // header path, matching the @ai-sdk/anthropic side. (This was a real bug
  // in earlier drafts: `clientOptions.authToken` silently dropped, so the
  // request went out unauthenticated.)
  const oauthHeaders =
    auth.type === "oauthToken"
      ? {
          Authorization: `Bearer ${auth.value}`,
          "anthropic-beta": "oauth-2025-04-20",
        }
      : undefined;

  const clientOptions = (() => {
    const base: Record<string, unknown> = {};
    if (baseUrl) base.baseURL = baseUrl;
    const mergedHeaders = { ...(headers ?? {}), ...(oauthHeaders ?? {}) };
    if (Object.keys(mergedHeaders).length > 0) base.defaultHeaders = mergedHeaders;
    return Object.keys(base).length > 0 ? base : undefined;
  })();

  return new ChatAnthropic({
    model: modelName,
    temperature,
    maxTokens,
    // anthropicApiKey is set for the apiKey path; for OAuth it's left unset
    // and the Bearer header in clientOptions.defaultHeaders provides auth.
    ...(auth.type === "apiKey" ? { anthropicApiKey: auth.value } : {}),
    ...(clientOptions ? { clientOptions } : {}),
  });
}

/**
 * Get role configuration for inspection/logging
 */
export function getRoleConfig(role: RPGAgentRole): RoleConfig {
  return RPG_ROLE_DEFAULTS[role];
}

/**
 * Resolve the model name + provider for a role without instantiating
 * a LangChain client. Use this when you need the metadata (e.g. to set
 * `gen_ai.request.model` on a Langfuse span) but the actual model
 * instance is created elsewhere via `getModelForRole`.
 *
 * Returns `provider` as the OTel `gen_ai.system` value
 * ("openai" for openai-compatible, "anthropic" otherwise).
 */
export function getModelInfoForRole(
  role: RPGAgentRole,
  options?: ModelOptions
): { modelName: string; provider: "openai" | "anthropic" } {
  const { modelName, provider } = resolveRoleModelConfig(role, options);
  return { modelName, provider };
}

/**
 * List all available roles with their configurations
 */
export function listRoles(): Array<{ role: RPGAgentRole; config: RoleConfig }> {
  return (Object.entries(RPG_ROLE_DEFAULTS) as [RPGAgentRole, RoleConfig][]).map(
    ([role, config]) => ({ role, config })
  );
}

// Re-exports from schema module
export {
  resolveModelId,
  resolveModelString,
  resolveTierConfig,
  loadLLMConfig,
  resetConfigCache,
} from "./llm-config-schema.js";
