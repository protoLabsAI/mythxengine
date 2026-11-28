/**
 * Resolves a role to a concrete model + auth + endpoint.
 *
 * Fallback chain (first hit wins):
 *   1. User assignment role override         (connections-config: roles[role])
 *   2. User assignment tier                  (connections-config: tiers[ROLE_TO_TIER[role]],
 *                                             then a tier it may borrow — TIER_BORROW_ORDER)
 *   3. Legacy llm-config.json                (findConfiguredTierConfig from llm-config-schema.ts)
 *   4. Hardcoded FALLBACK_TIERS              (panic path; emits a warning)
 *
 * Steps 1+2 produce a real Connection from the user's config. Steps 3+4
 * synthesize a minimal Connection so downstream code only ever deals with
 * one shape.
 *
 * Reads from `$RPG_MCP_DATA_DIR/llm-connections.json` (server-side mirror of
 * client localStorage). Cached for the process lifetime; call
 * `resetConnectionsCache()` for tests.
 */

import { readFileSync, existsSync, writeFileSync, mkdirSync, chmodSync, renameSync } from "fs";
import { dirname, join } from "path";
import { execSync } from "child_process";
import { homedir } from "os";

import {
  ConnectionsConfigSchema,
  type Connection,
  type ConnectionModelRef,
  type ConnectionsConfig,
  type OAuthSource,
} from "./connections-schema.js";
import { ROLE_TO_TIER, type RPGAgentRole, type TierName } from "@mythxengine/types";
import {
  FALLBACK_TIERS,
  findConfiguredTierConfig as resolveLegacyTierConfig,
  resolveModelId as resolveLegacyModelId,
  type TierConfig,
} from "./llm-config-schema.js";

// ---------------------------------------------------------------------------
// ResolvedModel — the unified output shape
// ---------------------------------------------------------------------------

export interface ResolvedModel {
  modelId: string;
  /** "anthropic" implies the Anthropic SDK; "openai-compatible" the OpenAI SDK. */
  providerKind: "anthropic" | "openai-compatible";
  auth:
    | { type: "apiKey"; value: string }
    | { type: "oauthToken"; value: string }
    /** No credential resolved. Caller may still try env-var fallback. */
    | { type: "none" };
  baseUrl?: string;
  headers?: Record<string, string>;
  /** Pass-through tuning, if the source layer specified them. */
  temperature?: number;
  maxTokens?: number;
  /** Telemetry breadcrumb. */
  source: "user-role-override" | "user-tier" | "legacy-config" | "fallback-default";
  connectionId?: string;
  connectionName?: string;
}

// ---------------------------------------------------------------------------
// Connections-config IO (server-side mirror of client localStorage)
// ---------------------------------------------------------------------------

const CONNECTIONS_FILENAME = "llm-connections.json";

let cachedConfig: ConnectionsConfig | null | undefined = undefined;

function configPath(): string {
  const baseDir = process.env.RPG_MCP_DATA_DIR ?? join(process.cwd(), "data");
  return join(baseDir, CONNECTIONS_FILENAME);
}

export function loadConnectionsConfig(): ConnectionsConfig | null {
  // Only the success path populates the cache. A miss or parse failure leaves
  // cachedConfig untouched so a later resolve will re-stat the disk — that
  // way a server that booted before the file existed picks it up when
  // written, and a repaired invalid file becomes live without a process
  // restart. existsSync on the hot path is cheap.
  if (cachedConfig) return cachedConfig;

  const path = configPath();
  if (!existsSync(path)) {
    return null;
  }

  try {
    const raw = readFileSync(path, "utf-8");
    const parsed = JSON.parse(raw);
    const validated = ConnectionsConfigSchema.parse(parsed);
    cachedConfig = validated;
    return validated;
  } catch (err) {
    console.warn(`[connections] Invalid config at ${path}:`, err);
    return null;
  }
}

export function saveConnectionsConfig(config: ConnectionsConfig): void {
  const validated = ConnectionsConfigSchema.parse(config);
  const path = configPath();
  // Atomic write: a partial in-place write would leave half-flushed JSON
  // behind, and the next loadConnectionsConfig() would fail to parse and
  // act as if the user had no connections. Write to a sibling tmp file in
  // the same directory (so the rename is on the same filesystem and
  // therefore atomic), chmod it owner-only, then rename into place.
  // Mirror file contains API keys — 0o600 / 0o700 perms throughout.
  // The mkdirSync `mode` only applies to directories actually created by
  // this call. In the common case where RPG_MCP_DATA_DIR already exists
  // (e.g. the user pre-created it), the file would otherwise live under
  // whatever permissions that pre-existing dir happened to have. Force
  // 0o700 on the dir + 0o600 on the file after the rename so the
  // guarantee holds on every save, not only first-create.
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    // chmod can fail on platforms that don't support POSIX modes (Windows);
    // tolerate that — the file-level chmod below still gives us the most
    // important protection.
  }
  const tmpPath = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmpPath, JSON.stringify(validated, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
  // writeFileSync above already supplies mode 0o600, but umask can mask
  // bits off — chmodSync re-asserts the floor. Tolerate failure here so a
  // non-POSIX FS can't turn permission hardening into a write failure
  // before the atomic rename even runs.
  try {
    chmodSync(tmpPath, 0o600);
  } catch {
    // The post-rename chmod below has the same tolerance; either layer
    // failing only weakens permissions, never integrity.
  }
  renameSync(tmpPath, path);
  // renameSync preserves the source's mode, but make this explicit — if
  // a future writer leaves a different mode on the tmp file, we still
  // land on 0o600 here. Tolerate failure: the rename has already
  // committed the data, so a chmod error must NOT make the save look
  // failed (the cache would also stay stale and diverge from disk).
  try {
    chmodSync(path, 0o600);
  } catch {
    // non-POSIX FS or chmod-restricted env — data is already atomically
    // persisted; the worst case is broader-than-intended permissions.
  }
  cachedConfig = validated;
}

export function resetConnectionsCache(): void {
  cachedConfig = undefined;
}

// ---------------------------------------------------------------------------
// Auth resolution — finds the actual credential value for a Connection
// or, for legacy/fallback paths, falls back to the environment chain.
// ---------------------------------------------------------------------------

/**
 * In-memory OAuth token cache. resolveModelForRole runs on every chat /
 * world-gen request, and the macOS Keychain lookup uses execSync (5 s
 * timeout) — caching avoids blocking the event loop on each request and
 * also avoids spamming the Keychain prompt. Claude OAuth tokens rotate
 * on the order of hours, so a 5-minute TTL is conservative and resets on
 * process restart anyway. Keyed by source ("" = auto-detect) so a user
 * with both sources configured doesn't poison one with the other.
 *
 * Failures are NOT cached — that way a Keychain that becomes available
 * later (or a freshly written credentials file) is picked up promptly.
 */
const OAUTH_TOKEN_TTL_MS = 5 * 60 * 1000;
const oauthTokenCache = new Map<string, { value: string; expires: number }>();

export function resetOAuthTokenCache(): void {
  oauthTokenCache.clear();
}

function resolveAnthropicEnvAuth(): ResolvedModel["auth"] {
  if (process.env.ANTHROPIC_API_KEY) {
    return { type: "apiKey", value: process.env.ANTHROPIC_API_KEY };
  }
  const oauth = resolveAnthropicOAuth();
  if (oauth) return { type: "oauthToken", value: oauth };
  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return { type: "oauthToken", value: process.env.ANTHROPIC_AUTH_TOKEN };
  }
  return { type: "none" };
}

function resolveOpenAICompatEnvAuth(role: RPGAgentRole, tier: TierName): ResolvedModel["auth"] {
  const roleEnvKey = `RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}`;
  const tierEnvKey = `RPG_LLM_API_KEY_${tier.toUpperCase()}`;
  const value = process.env[roleEnvKey] || process.env[tierEnvKey] || process.env.OPENAI_API_KEY;
  return value ? { type: "apiKey", value } : { type: "none" };
}

function resolveAnthropicOAuth(source?: OAuthSource): string | null {
  const cacheKey = source ?? "";
  const cached = oauthTokenCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  const token = readAnthropicOAuthSync(source);
  if (token) {
    oauthTokenCache.set(cacheKey, {
      value: token,
      expires: Date.now() + OAUTH_TOKEN_TTL_MS,
    });
  }
  return token;
}

function readAnthropicOAuthSync(source?: OAuthSource): string | null {
  // 1. Claude CLI credentials file
  if (!source || source === "claude-cli") {
    try {
      // Prefer process.env.HOME so tests can override the lookup path without
      // touching the real credentials file (os.homedir() ignores $HOME on Linux).
      const home = process.env.HOME || homedir();
      const credPath = join(home, ".claude", ".credentials.json");
      if (existsSync(credPath)) {
        const raw = readFileSync(credPath, "utf-8");
        const creds = JSON.parse(raw);
        if (creds.claudeAiOauth?.accessToken) {
          return creds.claudeAiOauth.accessToken;
        }
      }
    } catch (err) {
      // File missing or unreadable, JSON parse failure, etc. Don't break
      // the fallback chain — but keep visibility for debugging.
      if (process.env.DEBUG) {
        console.debug("[connections] Claude CLI credentials lookup failed:", err);
      }
    }
  }

  // 2. macOS Keychain
  if ((!source || source === "keychain") && process.platform === "darwin") {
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
    } catch (err) {
      // Entry not found, Keychain locked, permission denied, etc.
      // Distinguishing them isn't load-bearing for the fallback flow,
      // but a debug log helps when troubleshooting setup issues.
      if (process.env.DEBUG) {
        console.debug("[connections] macOS Keychain lookup failed:", err);
      }
    }
  }

  return null;
}

function resolveAuth(connection: Connection): ResolvedModel["auth"] {
  if (connection.kind === "anthropic-oauth") {
    const token = resolveAnthropicOAuth(connection.oauthSource);
    if (token) return { type: "oauthToken", value: token };
    return { type: "none" };
  }

  // anthropic + openai-compatible: API key path
  if (connection.apiKey) {
    return { type: "apiKey", value: connection.apiKey };
  }
  // apiKeyRef indirection is a documented seam for a future encrypted secret
  // store. v1 has no implementation, so a connection that relies on it would
  // silently fall back to ambient env credentials or run unauthenticated —
  // exactly the kind of footgun the schema is supposed to prevent. Throw
  // loudly until the secret store ships.
  if (connection.apiKeyRef) {
    throw new Error(
      `[connections] Connection "${connection.name}" (${connection.id}) uses ` +
        `apiKeyRef "${connection.apiKeyRef}", but the secret store is not yet ` +
        `implemented in v1. Set apiKey directly on the connection, or wait for ` +
        `the secret-store rollout.`
    );
  }
  return { type: "none" };
}

// ---------------------------------------------------------------------------
// Connection lookup helpers
// ---------------------------------------------------------------------------

function findConnection(config: ConnectionsConfig, ref: ConnectionModelRef): Connection | null {
  const conn = config.connections.find((c) => c.id === ref.connectionId);
  if (!conn || !conn.enabled) return null;
  return conn;
}

function buildResolvedFromConnection(
  conn: Connection,
  modelId: string,
  source: "user-role-override" | "user-tier"
): ResolvedModel {
  const providerKind: ResolvedModel["providerKind"] =
    conn.kind === "openai-compatible" ? "openai-compatible" : "anthropic";

  const headers: Record<string, string> = {};
  if (conn.kind === "anthropic-oauth") {
    headers["anthropic-beta"] = "oauth-2025-04-20";
  }

  return {
    modelId,
    providerKind,
    auth: resolveAuth(conn),
    baseUrl: conn.baseUrl,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    source,
    connectionId: conn.id,
    connectionName: conn.name,
  };
}

// ---------------------------------------------------------------------------
// Legacy fallback bridge — wrap a TierConfig in a synthetic Connection shape
// ---------------------------------------------------------------------------

function buildResolvedFromLegacyTier(
  role: RPGAgentRole,
  tier: TierName,
  tierConfig: TierConfig,
  source: "legacy-config" | "fallback-default"
): ResolvedModel {
  const modelId = resolveLegacyModelId(role, tier, tierConfig);
  const providerKind: ResolvedModel["providerKind"] =
    tierConfig.provider === "openai-compatible" ? "openai-compatible" : "anthropic";

  // Steps 3 + 4 have no Connection — pull credentials from the env chain
  // so the resolver is the single source of truth for auth. Callers can
  // assume that if auth.type === "none", no credential exists anywhere.
  const auth =
    providerKind === "openai-compatible"
      ? resolveOpenAICompatEnvAuth(role, tier)
      : resolveAnthropicEnvAuth();

  return {
    modelId,
    providerKind,
    auth,
    baseUrl: tierConfig.baseUrl,
    headers: tierConfig.headers,
    temperature: tierConfig.temperature,
    maxTokens: tierConfig.maxTokens,
    source,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ResolveOptions {
  /** Explicit modelId override (highest priority within the chosen connection). */
  modelId?: string;
}

/**
 * Tiers a role may borrow from when the user left its own tier unassigned
 * but assigned another one. Only the creative tier borrows, and only from
 * smart: the orchestrator defaulted to smart until #863 moved it to
 * creative, so a user whose only assignment is the smart tier keeps the GM
 * on their own connection (one tier up, never a downgrade) instead of
 * falling through to the shipped config or the hardcoded Anthropic fallback.
 * The fast tier never borrows — promoting cheap roles onto an expensive
 * connection would change their cost — and smart has nothing above it.
 */
const TIER_BORROW_ORDER: Readonly<Record<TierName, readonly TierName[]>> = Object.freeze({
  fast: Object.freeze([] as const),
  creative: Object.freeze(["smart"] as const),
  smart: Object.freeze([] as const),
});

// Step 4 (hardcoded fallback) is the steady state for any install that
// hasn't created a connections-config.json — `console.warn` on every
// resolve would flood the logs and bury real failures. Track which roles
// have already been warned and only emit once per role per process.
const warnedFallbackRoles = new Set<RPGAgentRole>();

export function resolveModelForRole(role: RPGAgentRole, options?: ResolveOptions): ResolvedModel {
  const tier = ROLE_TO_TIER[role];
  const config = loadConnectionsConfig();

  // Step 1: user role override
  const roleRef = config?.assignment.roles[role];
  if (roleRef) {
    const conn = findConnection(config, roleRef);
    if (conn) {
      return buildResolvedFromConnection(
        conn,
        options?.modelId ?? roleRef.modelId,
        "user-role-override"
      );
    }
  }

  // Step 2: user tier — the role's own tier first, then any tier it may
  // borrow from (see TIER_BORROW_ORDER).
  for (const candidateTier of [tier, ...TIER_BORROW_ORDER[tier]]) {
    const tierRef = config?.assignment.tiers[candidateTier];
    if (!tierRef) continue;
    const conn = findConnection(config, tierRef);
    if (conn) {
      return buildResolvedFromConnection(conn, options?.modelId ?? tierRef.modelId, "user-tier");
    }
  }

  // Step 3: legacy llm-config.json
  const legacyTier = resolveLegacyTierConfig(role, tier);
  if (legacyTier) {
    const resolved = buildResolvedFromLegacyTier(role, tier, legacyTier, "legacy-config");
    return { ...resolved, modelId: options?.modelId ?? resolved.modelId };
  }

  // Step 4: hardcoded fallback
  if (!warnedFallbackRoles.has(role)) {
    warnedFallbackRoles.add(role);
    console.warn(
      `[connections] No config found for role=${role}; using hardcoded fallback (${FALLBACK_TIERS[tier].model})`
    );
  }
  const fallback = buildResolvedFromLegacyTier(
    role,
    tier,
    FALLBACK_TIERS[tier],
    "fallback-default"
  );
  return { ...fallback, modelId: options?.modelId ?? fallback.modelId };
}

/**
 * Test helper — clears the once-per-role warn dedupe so a suite that
 * exercises the fallback path multiple times can still observe each
 * emission independently.
 */
export function resetFallbackWarnings(): void {
  warnedFallbackRoles.clear();
}
