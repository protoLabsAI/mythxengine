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

// ============================================================================
// Connections layer — user-managed providers + per-tier/role assignment.
// See docs/llm-connections-redesign.md.
// ============================================================================

export type ConnectionKind = "anthropic" | "anthropic-oauth" | "openai-compatible";

export type ModelCapability =
  | "text"
  | "vision"
  | "function_calling"
  | "reasoning"
  | "embedding"
  | "image_generation";

export type OAuthSource = "claude-cli" | "keychain";

export interface ConnectionHealth {
  status: "ok" | "fail" | "unknown";
  lastCheck?: string;
  latency?: number;
  error?: string;
}

/** Fields shared by every connection kind. */
export interface ConnectionBase {
  id: string;
  name: string;
  availableModels: string[];
  modelCapabilities?: Record<string, ModelCapability[]>;
  enabled: boolean;
  builtin?: boolean;
  health?: ConnectionHealth;
}

/**
 * Discriminated by `kind`. `openai-compatible` requires `baseUrl` so a
 * misconfigured connection fails validation rather than silently routing
 * to api.openai.com.
 */
export type Connection =
  | (ConnectionBase & {
      kind: "anthropic";
      baseUrl?: string;
      apiKey?: string;
      apiKeyRef?: string;
    })
  | (ConnectionBase & {
      kind: "anthropic-oauth";
      baseUrl?: string;
      oauthSource?: OAuthSource;
    })
  | (ConnectionBase & {
      kind: "openai-compatible";
      baseUrl: string;
      apiKey?: string;
      apiKeyRef?: string;
    });

export type TierName = "fast" | "smart" | "creative";

export interface ConnectionModelRef {
  connectionId: string;
  modelId: string;
}

export interface TierRoleAssignment {
  tiers: {
    fast?: ConnectionModelRef;
    smart?: ConnectionModelRef;
    creative?: ConnectionModelRef;
  };
  roles: Partial<Record<RPGAgentRole, ConnectionModelRef>>;
}

export interface ConnectionsConfig {
  version: 1;
  connections: Connection[];
  assignment: TierRoleAssignment;
}

export declare const ConnectionKindSchema: z.ZodEnum<
  ["anthropic", "anthropic-oauth", "openai-compatible"]
>;
export declare const ModelCapabilitySchema: z.ZodEnum<
  ["text", "vision", "function_calling", "reasoning", "embedding", "image_generation"]
>;
export declare const OAuthSourceSchema: z.ZodEnum<["claude-cli", "keychain"]>;
export declare const ConnectionHealthSchema: z.ZodType<ConnectionHealth>;
export declare const ConnectionSchema: z.ZodType<Connection>;
export declare const TierNameSchema: z.ZodEnum<["fast", "smart", "creative"]>;
export declare const RPGAgentRoleSchema: z.ZodEnum<
  [
    "orchestrator",
    "player-researcher",
    "world-generator",
    "deep-roleplay",
    "ai-player",
    "combat-narrator",
    "scene-framer",
  ]
>;
export declare const ConnectionModelRefSchema: z.ZodType<ConnectionModelRef>;
export declare const TierRoleAssignmentSchema: z.ZodType<TierRoleAssignment>;
export declare const ConnectionsConfigSchema: z.ZodType<ConnectionsConfig>;

export declare const TIER_NAMES: readonly ["fast", "smart", "creative"];
export declare const RPG_AGENT_ROLES: readonly [
  "orchestrator",
  "player-researcher",
  "world-generator",
  "deep-roleplay",
  "ai-player",
  "combat-narrator",
  "scene-framer",
];
export declare const ROLE_TO_TIER: Record<RPGAgentRole, TierName>;

export declare function isRPGAgentRole(value: string): value is RPGAgentRole;

export interface ResolvedModel {
  modelId: string;
  providerKind: "anthropic" | "openai-compatible";
  auth:
    | { type: "apiKey"; value: string }
    | { type: "oauthToken"; value: string }
    | { type: "none" };
  baseUrl?: string;
  headers?: Record<string, string>;
  temperature?: number;
  maxTokens?: number;
  source: "user-role-override" | "user-tier" | "legacy-config" | "fallback-default";
  connectionId?: string;
  connectionName?: string;
}

export interface ResolveOptions {
  modelId?: string;
}

export declare function resolveModelForRole(
  role: RPGAgentRole,
  options?: ResolveOptions
): ResolvedModel;

export declare function loadConnectionsConfig(): ConnectionsConfig | null;
export declare function saveConnectionsConfig(config: ConnectionsConfig): void;
export declare function resetConnectionsCache(): void;
export declare function resetOAuthTokenCache(): void;

/**
 * Boolean snapshot of which Anthropic OAuth sources currently hold a usable
 * token, returned WITHOUT the token itself. Used by the
 * `/api/connections/cli/claude/status` detection endpoint and the first-run
 * onboarding wizard.
 */
export interface AnthropicOAuthSourceProbe {
  credentialsFile: boolean;
  keychain: boolean;
}

export declare function probeAnthropicOAuthSources(): AnthropicOAuthSourceProbe;
