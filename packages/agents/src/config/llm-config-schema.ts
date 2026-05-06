/**
 * LLM Config Schema and Loader
 *
 * Provides Zod schemas, types, constants, and resolution functions for
 * multi-provider LLM configuration via llm-config.json.
 *
 * Supports: Anthropic and OpenAI-compatible endpoints (Groq, Ollama, vLLM, etc.)
 */

import { z } from "zod";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { ROLE_TO_TIER, type TierName } from "@mythxengine/types";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const ProviderTypeSchema = z.enum(["anthropic", "openai-compatible"]);

export const TierConfigSchema = z.object({
  provider: ProviderTypeSchema,
  model: z.string(),
  baseUrl: z.string().url().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().positive().optional(),
  headers: z.record(z.string(), z.string()).optional(),
});

export const LLMConfigSchema = z.object({
  tiers: z
    .object({
      fast: TierConfigSchema.optional(),
      smart: TierConfigSchema.optional(),
      creative: TierConfigSchema.optional(),
    })
    .optional(),
  roles: z.record(z.string(), TierConfigSchema).optional(),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProviderType = z.infer<typeof ProviderTypeSchema>;
export type TierConfig = z.infer<typeof TierConfigSchema>;
export type LLMConfig = z.infer<typeof LLMConfigSchema>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const FALLBACK_TIERS: Record<"fast" | "smart" | "creative", TierConfig> = {
  fast: { provider: "anthropic", model: "claude-haiku-4-5" },
  smart: { provider: "anthropic", model: "claude-opus-4-6" },
  creative: { provider: "anthropic", model: "claude-sonnet-4-6" },
};

/**
 * @deprecated Use `ROLE_TO_TIER` from `@mythxengine/types` directly. This
 * alias remains for any external caller still importing the old name; the
 * underlying mapping is now the single source of truth in
 * `@mythxengine/types/src/llm-roles.ts`.
 */
export const ROLE_CATEGORIES: Record<string, TierName> = ROLE_TO_TIER;

// ---------------------------------------------------------------------------
// Config loader
// ---------------------------------------------------------------------------

let cachedConfig: LLMConfig | null | undefined = undefined;

/**
 * Loads and validates llm-config.json.
 *
 * Search order:
 * 1. configPath param (bypasses cache when provided)
 * 2. $RPG_LLM_CONFIG env
 * 3. $RPG_MCP_DATA_DIR/llm-config.json
 * 4. ./llm-config.json
 *
 * Returns null if no file found. Caches result for process lifetime.
 * Logs warning on invalid config.
 */
export function loadLLMConfig(configPath?: string): LLMConfig | null {
  // If an explicit path is provided, load it directly (skip and overwrite cache)
  if (configPath !== undefined) {
    const result = loadFromPath(configPath);
    cachedConfig = result;
    return result;
  }

  // Return cached result if available
  if (cachedConfig !== undefined) {
    return cachedConfig;
  }

  // Search order
  const candidates: string[] = [];

  if (process.env.RPG_LLM_CONFIG) {
    candidates.push(process.env.RPG_LLM_CONFIG);
  }

  if (process.env.RPG_MCP_DATA_DIR) {
    candidates.push(join(process.env.RPG_MCP_DATA_DIR, "llm-config.json"));
  }

  candidates.push(join(process.cwd(), "llm-config.json"));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const result = loadFromPath(candidate);
      cachedConfig = result;
      return result;
    }
  }

  cachedConfig = null;
  return null;
}

function loadFromPath(filePath: string): LLMConfig | null {
  if (!existsSync(filePath)) {
    return null;
  }

  try {
    const raw = readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    const validated = LLMConfigSchema.parse(parsed);
    console.log(`[llm-config] Loaded config from ${filePath}`);
    return validated;
  } catch (err) {
    console.warn(`[llm-config] Invalid config at ${filePath}:`, err);
    return null;
  }
}

/**
 * Clears the config cache. Used for testing.
 */
export function resetConfigCache(): void {
  cachedConfig = undefined;
}

// ---------------------------------------------------------------------------
// Resolution functions
// ---------------------------------------------------------------------------

/**
 * Resolves TierConfig for a given role and category.
 *
 * Priority:
 * 1. Config role override
 * 2. Config tier
 * 3. Fallback tier
 */
export function resolveTierConfig(role: string, category: string, configPath?: string): TierConfig {
  const config = loadLLMConfig(configPath);

  // 1. Role override in config
  if (config?.roles?.[role]) {
    return config.roles[role];
  }

  // 2. Tier from config
  const tierKey = category as "fast" | "smart" | "creative";
  if (config?.tiers?.[tierKey]) {
    return config.tiers[tierKey]!;
  }

  // 3. Fallback
  return FALLBACK_TIERS[tierKey] ?? FALLBACK_TIERS.smart;
}

/**
 * Resolves the final model ID string.
 *
 * Priority:
 * 1. modelIdOverride
 * 2. RPG_MODEL_{ROLE} env var
 * 3. tierConfig.model
 * 4. RPG_MODEL_{CATEGORY} env var
 * 5. Fallback tier model
 */
export function resolveModelId(
  role: string,
  category: string,
  tierConfig: TierConfig,
  modelIdOverride?: string
): string {
  if (modelIdOverride) {
    return modelIdOverride;
  }

  const roleEnvKey = `RPG_MODEL_${role.toUpperCase().replace(/-/g, "_")}`;
  if (process.env[roleEnvKey]) {
    return process.env[roleEnvKey]!;
  }

  if (tierConfig.model) {
    return tierConfig.model;
  }

  const categoryEnvKey = `RPG_MODEL_${category.toUpperCase()}`;
  if (process.env[categoryEnvKey]) {
    return process.env[categoryEnvKey]!;
  }

  const tierKey = category as "fast" | "smart" | "creative";
  return FALLBACK_TIERS[tierKey]?.model ?? FALLBACK_TIERS.smart.model;
}

/**
 * Resolves the model string in "provider:model" format.
 *
 * Provider mapping:
 * - "anthropic"         → "anthropic"
 * - "openai-compatible" → "openai"
 */
export function resolveModelString(role: string, configPath?: string): string {
  const category = ROLE_CATEGORIES[role] ?? "smart";
  const tierConfig = resolveTierConfig(role, category, configPath);
  const modelId = resolveModelId(role, category, tierConfig);

  const providerPrefix = tierConfig.provider === "openai-compatible" ? "openai" : "anthropic";

  return `${providerPrefix}:${modelId}`;
}
