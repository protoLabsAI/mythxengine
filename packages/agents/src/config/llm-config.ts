/**
 * LLM Provider Configuration
 *
 * Category-based model selection for RPG agent roles.
 * Inspired by rabbit-hole.io patterns but simplified for RPG use cases.
 *
 * Categories:
 * - fast: Quick responses, low cost (Haiku-class)
 * - smart: Balanced capability (Sonnet-class)
 * - creative: High creativity, nuanced output (Sonnet with high temp)
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { z } from "zod";

/**
 * Model category determines capability tier
 */
export type RPGModelCategory = "fast" | "smart" | "creative";

/**
 * Agent roles in the RPG system
 */
export type RPGAgentRole =
  | "orchestrator" // Main GM agent
  | "gm-researcher" // Quick world/rules lookups (GM-only secrets)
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
  "gm-researcher": {
    category: "fast",
    temperature: 0.3,
    description: "Quick lookups for GM decisions (includes secrets)",
  },
  "player-researcher": {
    category: "fast",
    temperature: 0.3,
    description: "Player-safe lookups (no spoilers or secrets)",
  },
  "world-generator": {
    category: "smart",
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
    category: "fast",
    temperature: 0.7,
    description: "Combat action descriptions",
  },
  "scene-framer": {
    category: "smart",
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
  smart: "claude-sonnet-4-5",
  creative: "claude-sonnet-4-5", // High creativity uses Sonnet with high temperature
};

/**
 * Environment variable names for model overrides
 */
const ENV_MODEL_KEYS: Record<RPGModelCategory, string> = {
  fast: "RPG_MODEL_FAST",
  smart: "RPG_MODEL_SMART",
  creative: "RPG_MODEL_CREATIVE",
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
 * Get the model ID for a category, respecting environment overrides
 */
function getModelId(category: RPGModelCategory): string {
  const envKey = ENV_MODEL_KEYS[category];
  return process.env[envKey] || DEFAULT_MODELS[category];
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
 * @returns Configured ChatAnthropic instance
 *
 * @example
 * ```typescript
 * const gmModel = getModelForRole("orchestrator");
 * const researchModel = getModelForRole("gm-researcher", { maxTokens: 1024 });
 * const customModel = getModelForRole("ai-player", { modelId: "claude-opus-4-20250514" });
 * ```
 */
export function getModelForRole(
  role: RPGAgentRole,
  options?: ModelOptions
): ChatAnthropic {
  // Validate options if provided
  const validatedOptions = options ? ModelOptionsSchema.parse(options) : undefined;

  const config = RPG_ROLE_DEFAULTS[role];
  const categoryModelId = getModelId(config.category);

  // Check for role-specific model override from env
  const roleEnvKey = `RPG_MODEL_${role.toUpperCase().replace(/-/g, "_")}`;
  const roleModelOverride = process.env[roleEnvKey];

  // Model selection priority: explicit > role env > category env > default
  const finalModelId = validatedOptions?.modelId || roleModelOverride || categoryModelId;

  return new ChatAnthropic({
    model: finalModelId,
    temperature: validatedOptions?.temperature ?? config.temperature,
    maxTokens: validatedOptions?.maxTokens,
    anthropicApiKey: validatedOptions?.apiKey || process.env.ANTHROPIC_API_KEY,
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
