/**
 * Connections schema — user-managed LLM provider connections + per-tier/per-role
 * model assignment. Replaces the static llm-config.json model in spirit; the
 * old schema is still read as a fallback (see connections-resolver.ts).
 *
 * Design doc: docs/llm-connections-redesign.md
 */

import { z } from "zod";
import {
  RPG_AGENT_ROLES,
  RPGAgentRoleSchema,
  TIER_NAMES,
  TierNameSchema,
  ROLE_TO_TIER,
  isRPGAgentRole,
  type RPGAgentRole,
  type TierName,
} from "@mythxengine/types";

// Re-export the shared role/tier surface so existing
// `import { RPGAgentRole } from "@mythxengine/agents/config"` callers keep
// working without forcing them to switch import paths.
export {
  RPG_AGENT_ROLES,
  RPGAgentRoleSchema,
  TIER_NAMES,
  TierNameSchema,
  ROLE_TO_TIER,
  isRPGAgentRole,
};
export type { RPGAgentRole, TierName };

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

export const ConnectionKindSchema = z.enum(["anthropic", "anthropic-oauth", "openai-compatible"]);
export type ConnectionKind = z.infer<typeof ConnectionKindSchema>;

export const ModelCapabilitySchema = z.enum([
  "text",
  "vision",
  "function_calling",
  "reasoning",
  "embedding",
  "image_generation",
]);
export type ModelCapability = z.infer<typeof ModelCapabilitySchema>;

export const OAuthSourceSchema = z.enum(["claude-cli", "keychain"]);
export type OAuthSource = z.infer<typeof OAuthSourceSchema>;

export const ConnectionHealthSchema = z.object({
  status: z.enum(["ok", "fail", "unknown"]),
  lastCheck: z.string().optional(),
  latency: z.number().optional(),
  error: z.string().optional(),
});
export type ConnectionHealth = z.infer<typeof ConnectionHealthSchema>;

// Discriminated union by `kind`. The shared base lives once; each variant
// adds its own auth shape. The key constraint: `openai-compatible` REQUIRES
// `baseUrl` — without it, `@ai-sdk/openai` silently defaults to
// https://api.openai.com/v1, sending traffic to the wrong service instead
// of failing at validation. anthropic-oauth has no apiKey field; the
// credential comes from `oauthSource` resolution at use-time.
const ConnectionBaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  availableModels: z.array(z.string()).default([]),
  modelCapabilities: z.record(z.string(), z.array(ModelCapabilitySchema)).optional(),
  enabled: z.boolean().default(true),
  /** Built-in connections (e.g. the bundled demo gateway) cannot be deleted. */
  builtin: z.boolean().optional(),
  health: ConnectionHealthSchema.optional(),
});

export const ConnectionSchema = z.discriminatedUnion("kind", [
  ConnectionBaseSchema.extend({
    kind: z.literal("anthropic"),
    baseUrl: z.string().url().optional(),
    /** v1 backing for the API key. Plaintext in localStorage today. */
    apiKey: z.string().optional(),
    /** Future indirection. Resolves through a secret store; ignored if apiKey is set. */
    apiKeyRef: z.string().optional(),
  }),
  ConnectionBaseSchema.extend({
    kind: z.literal("anthropic-oauth"),
    baseUrl: z.string().url().optional(),
    /** Selects which OAuth source to read. Both probed if absent. */
    oauthSource: OAuthSourceSchema.optional(),
  }),
  ConnectionBaseSchema.extend({
    kind: z.literal("openai-compatible"),
    /** Required: omitting this would silently route to api.openai.com. */
    baseUrl: z.string().url(),
    apiKey: z.string().optional(),
    apiKeyRef: z.string().optional(),
  }),
]);
export type Connection = z.infer<typeof ConnectionSchema>;

// ---------------------------------------------------------------------------
// Tier + Role assignment
// ---------------------------------------------------------------------------

/** A pointer to "model X on connection Y". */
export const ConnectionModelRefSchema = z.object({
  connectionId: z.string().min(1),
  modelId: z.string().min(1),
});
export type ConnectionModelRef = z.infer<typeof ConnectionModelRefSchema>;

/**
 * Per-role override map. Every role key is optional, so any subset parses.
 *
 * Built as a strict object (not `z.record(RPGAgentRoleSchema, …)`): in zod 4
 * an enum-keyed `z.record` is EXHAUSTIVE — it would require every role to be
 * present and type as a full `Record<RPGAgentRole, …>`. An object of optional
 * keys stays a partial map on both zod 3 and zod 4, and `.strict()` rejects any
 * key outside the role enum (matching the old enum-keyed record's key check).
 */
const roleOverrideShape = Object.fromEntries(
  RPG_AGENT_ROLES.map((role) => [role, ConnectionModelRefSchema.optional()])
) as Record<RPGAgentRole, z.ZodOptional<typeof ConnectionModelRefSchema>>;
export const RoleOverrideSchema = z.object(roleOverrideShape).strict();

export const TierRoleAssignmentSchema = z.object({
  tiers: z
    .object({
      fast: ConnectionModelRefSchema.optional(),
      smart: ConnectionModelRefSchema.optional(),
      creative: ConnectionModelRefSchema.optional(),
    })
    .default({}),
  /**
   * Per-role override. Applied before tier lookup. Use for things like pinning
   * `world-generator` to a specific creative model regardless of the creative
   * tier selection.
   */
  roles: RoleOverrideSchema.default({}),
});
export type TierRoleAssignment = z.infer<typeof TierRoleAssignmentSchema>;

// ---------------------------------------------------------------------------
// Top-level config (what gets persisted to disk on the server side)
// ---------------------------------------------------------------------------

export const ConnectionsConfigSchema = z.object({
  version: z.literal(1).default(1),
  connections: z.array(ConnectionSchema).default([]),
  assignment: TierRoleAssignmentSchema.default({ tiers: {}, roles: {} }),
});
export type ConnectionsConfig = z.infer<typeof ConnectionsConfigSchema>;

// (Helpers like ROLE_TO_TIER and isRPGAgentRole live in @mythxengine/types
// and are re-exported at the top of this file for back-compat.)
