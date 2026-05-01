/**
 * Type declarations for @mythxengine/agents/config
 *
 * Covers both the LangChain-based model helpers (llm-config.ts)
 * and the provider-agnostic schema/loader (llm-config-schema.ts).
 */

import type { z } from "zod";

// ============================================================================
// LangChain model helpers (llm-config.ts)
// ============================================================================

export type RPGModelCategory = "fast" | "smart" | "creative";

export type RPGAgentRole =
  | "orchestrator"
  | "player-researcher"
  | "world-generator"
  | "deep-roleplay"
  | "ai-player"
  | "combat-narrator"
  | "scene-framer";

export interface ModelOptions {
  temperature?: number;
  maxTokens?: number;
}

export declare const ModelOptionsSchema: z.ZodObject<{
  temperature: z.ZodOptional<z.ZodNumber>;
  maxTokens: z.ZodOptional<z.ZodNumber>;
}>;

export declare const RPG_ROLE_DEFAULTS: Record<RPGAgentRole, RPGModelCategory>;
export declare const DEFAULT_MODELS: Record<RPGModelCategory, string>;

export declare function getModelForRole(
  role: RPGAgentRole | string,
  options?: ModelOptions
): unknown;

export declare function getRoleConfig(role: RPGAgentRole | string): {
  category: RPGModelCategory;
  model: string;
};

export declare function listRoles(): RPGAgentRole[];

// ============================================================================
// Provider-agnostic schema types (llm-config-schema.ts)
// ============================================================================

export type ProviderType = "anthropic" | "openai-compatible";

export interface TierConfig {
  provider: ProviderType;
  model: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  headers?: Record<string, string>;
}

export interface LLMConfig {
  tiers?: {
    fast?: TierConfig;
    smart?: TierConfig;
    creative?: TierConfig;
  };
  roles?: Record<string, TierConfig>;
}

export declare const ProviderTypeSchema: z.ZodEnum<["anthropic", "openai-compatible"]>;
export declare const TierConfigSchema: z.ZodObject<{
  provider: z.ZodEnum<["anthropic", "openai-compatible"]>;
  model: z.ZodString;
  baseUrl: z.ZodOptional<z.ZodString>;
  temperature: z.ZodOptional<z.ZodNumber>;
  maxTokens: z.ZodOptional<z.ZodNumber>;
  headers: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
}>;
export declare const LLMConfigSchema: z.ZodObject<{
  tiers: z.ZodOptional<
    z.ZodObject<{
      fast: z.ZodOptional<typeof TierConfigSchema>;
      smart: z.ZodOptional<typeof TierConfigSchema>;
      creative: z.ZodOptional<typeof TierConfigSchema>;
    }>
  >;
  roles: z.ZodOptional<z.ZodRecord<z.ZodString, typeof TierConfigSchema>>;
}>;

export declare const FALLBACK_TIERS: Record<"fast" | "smart" | "creative", TierConfig>;
export declare const ROLE_CATEGORIES: Record<string, "fast" | "smart" | "creative">;

export declare function loadLLMConfig(configPath?: string): LLMConfig | null;
export declare function resetConfigCache(): void;
export declare function resolveTierConfig(
  role: string,
  category: string,
  configPath?: string
): TierConfig;
export declare function resolveModelId(
  role: string,
  category: string,
  tierConfig: TierConfig,
  modelIdOverride?: string
): string;
export declare function resolveModelString(role: string, configPath?: string): string;
