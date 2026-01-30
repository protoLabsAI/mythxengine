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
  fast: "claude-3-5-haiku-latest",
  smart: "claude-sonnet-4-20250514",
  creative: "claude-sonnet-4-20250514",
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
 * Options for model instantiation
 */
export interface ModelOptions {
  temperature?: number;
  maxTokens?: number;
  apiKey?: string;
}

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
 * @param role - The agent role requiring the model
 * @param overrides - Optional overrides for temperature, max tokens, etc.
 * @returns Configured ChatAnthropic instance
 *
 * @example
 * ```typescript
 * const gmModel = getModelForRole("orchestrator");
 * const researchModel = getModelForRole("gm-researcher", { maxTokens: 1024 });
 * ```
 */
export function getModelForRole(
  role: RPGAgentRole,
  overrides?: ModelOptions
): ChatAnthropic {
  const config = RPG_ROLE_DEFAULTS[role];
  const modelId = getModelId(config.category);

  // Check for role-specific model override
  const roleEnvKey = `RPG_MODEL_${role.toUpperCase().replace(/-/g, "_")}`;
  const roleModelOverride = process.env[roleEnvKey];

  return new ChatAnthropic({
    model: roleModelOverride || modelId,
    temperature: overrides?.temperature ?? config.temperature,
    maxTokens: overrides?.maxTokens,
    anthropicApiKey: overrides?.apiKey || process.env.ANTHROPIC_API_KEY,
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
