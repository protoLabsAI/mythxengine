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
