/**
 * LLM Configuration Exports
 */

export {
  type RPGModelCategory,
  type RPGAgentRole,
  type ModelOptions,
  ModelOptionsSchema,
  RPG_ROLE_DEFAULTS,
  DEFAULT_MODELS,
  getModelForRole,
  getRoleConfig,
  listRoles,
} from "./llm-config.js";

export {
  type ProviderType,
  type TierConfig,
  type LLMConfig,
  ProviderTypeSchema,
  TierConfigSchema,
  LLMConfigSchema,
  FALLBACK_TIERS,
  ROLE_CATEGORIES,
  loadLLMConfig,
  resetConfigCache,
  resolveTierConfig,
  resolveModelId,
  resolveModelString,
} from "./llm-config-schema.js";

// New connections layer — user-managed providers + per-tier/role assignment.
// See docs/llm-connections-redesign.md.
export {
  type ConnectionKind,
  type ModelCapability,
  type OAuthSource,
  type ConnectionHealth,
  type Connection,
  type TierName,
  type ConnectionModelRef,
  type TierRoleAssignment,
  type ConnectionsConfig,
  ConnectionKindSchema,
  ModelCapabilitySchema,
  OAuthSourceSchema,
  ConnectionHealthSchema,
  ConnectionSchema,
  TierNameSchema,
  RPGAgentRoleSchema,
  ConnectionModelRefSchema,
  TierRoleAssignmentSchema,
  ConnectionsConfigSchema,
  TIER_NAMES,
  RPG_AGENT_ROLES,
  ROLE_TO_TIER,
  isRPGAgentRole,
} from "./connections-schema.js";

export {
  type ResolvedModel,
  type ResolveOptions,
  type AnthropicOAuthSourceProbe,
  resolveModelForRole,
  loadConnectionsConfig,
  saveConnectionsConfig,
  resetConnectionsCache,
  resetOAuthTokenCache,
  probeAnthropicOAuthSources,
} from "./connections-resolver.js";
