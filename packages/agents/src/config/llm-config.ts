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
import Anthropic from "@anthropic-ai/sdk";
import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execSync } from "node:child_process";
import { resolveTierConfig, resolveModelId } from "./llm-config-schema.js";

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
 * Resolve Claude CLI OAuth token or macOS Keychain credential.
 * Returns undefined if no CLI auth is available.
 */
function resolveClaudeCliToken(): string | undefined {
  // Try Claude CLI OAuth file
  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);
    if (creds.claudeAiOauth?.accessToken) {
      return creds.claudeAiOauth.accessToken;
    }
  } catch {
    // continue
  }

  // Try ANTHROPIC_AUTH_TOKEN env var
  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return process.env.ANTHROPIC_AUTH_TOKEN;
  }

  // Try macOS Keychain
  if (process.platform === "darwin") {
    try {
      const raw = execSync('security find-generic-password -s "Claude Code-credentials" -w', {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      const creds = JSON.parse(raw);
      if (creds.claudeAiOauth?.accessToken) {
        return creds.claudeAiOauth.accessToken;
      }
    } catch {
      // Keychain entry not found
    }
  }

  return undefined;
}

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
export function getModelForRole(role: RPGAgentRole, options?: ModelOptions): BaseChatModel {
  // Validate options if provided
  const validatedOptions = options ? ModelOptionsSchema.parse(options) : undefined;

  const roleConfig = RPG_ROLE_DEFAULTS[role];

  // Get tier config via schema resolution (respects llm-config.json)
  const tierConfig = resolveTierConfig(role, roleConfig.category);

  // Resolve model ID using shared resolution logic
  const modelName = resolveModelId(
    role,
    roleConfig.category,
    tierConfig,
    validatedOptions?.modelId
  );

  // Merge temperature: options > tier config > role default
  const temperature =
    validatedOptions?.temperature ?? tierConfig.temperature ?? roleConfig.temperature;

  // Merge maxTokens: options > tier config
  const maxTokens = validatedOptions?.maxTokens ?? tierConfig.maxTokens;

  // Resolve API key with role > tier > provider default chain
  const roleApiKeyEnv = `RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}`;
  const tierApiKeyEnv = `RPG_LLM_API_KEY_${roleConfig.category.toUpperCase()}`;

  if (tierConfig.provider === "openai-compatible") {
    const openAIApiKey =
      process.env[roleApiKeyEnv] ||
      process.env[tierApiKeyEnv] ||
      process.env.OPENAI_API_KEY ||
      "placeholder";

    return new ChatOpenAI({
      modelName,
      temperature,
      maxTokens,
      openAIApiKey,
      configuration: {
        baseURL: tierConfig.baseUrl,
        defaultHeaders: tierConfig.headers,
      },
    });
  }

  // Anthropic provider — credential chain: env vars → CLI OAuth → Keychain
  const anthropicApiKey =
    process.env[roleApiKeyEnv] ||
    process.env[tierApiKeyEnv] ||
    validatedOptions?.apiKey ||
    process.env.ANTHROPIC_API_KEY;

  // If no API key, try OAuth token (CLI auth / Keychain)
  const oauthToken = !anthropicApiKey ? resolveClaudeCliToken() : undefined;

  const clientOptions =
    tierConfig.baseUrl || tierConfig.headers
      ? {
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
          ...(tierConfig.headers ? { defaultHeaders: tierConfig.headers } : {}),
        }
      : undefined;

  if (oauthToken) {
    // OAuth path: use createClient to bypass ChatAnthropic's apiKey requirement.
    // The raw @anthropic-ai/sdk doesn't support authToken — set Authorization header manually.
    return new ChatAnthropic({
      model: modelName,
      temperature,
      maxTokens,
      createClient: (opts) =>
        new Anthropic({
          ...opts,
          apiKey: "oauth-placeholder", // Required by SDK but overridden by Authorization header
          defaultHeaders: {
            Authorization: `Bearer ${oauthToken}`,
            "anthropic-beta": "oauth-2025-04-20",
            ...tierConfig.headers,
          },
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
        }),
    });
  }

  return new ChatAnthropic({
    model: modelName,
    temperature,
    maxTokens,
    anthropicApiKey,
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
