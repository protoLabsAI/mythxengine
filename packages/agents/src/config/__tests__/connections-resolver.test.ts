/**
 * Tests for the connections resolver — fallback chain, lookup behavior,
 * and synthetic-Connection bridging from the legacy llm-config.json shape.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import {
  resolveModelForRole,
  resetConnectionsCache,
  resetOAuthTokenCache,
  resetFallbackWarnings,
  saveConnectionsConfig,
  loadConnectionsConfig,
} from "../connections-resolver.js";
import { ConnectionsConfigSchema } from "../connections-schema.js";
import { resetConfigCache } from "../llm-config-schema.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");

describe("connections-resolver", () => {
  let dataDir: string;
  const originalEnv = process.env;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), "rpg-conn-test-"));
    // Strip all ambient auth keys so tests that assert "no credentials found"
    // don't accidentally pick up keys from the developer's shell environment.
    const cleanEnv = Object.fromEntries(
      Object.entries(originalEnv).filter(
        ([key]) =>
          key !== "ANTHROPIC_API_KEY" &&
          key !== "OPENAI_API_KEY" &&
          key !== "ANTHROPIC_AUTH_TOKEN" &&
          !key.startsWith("RPG_LLM_API_KEY_")
      )
    );
    process.env = { ...cleanEnv, RPG_MCP_DATA_DIR: dataDir };
    resetConnectionsCache();
    resetConfigCache();
    resetOAuthTokenCache();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetConnectionsCache();
    resetConfigCache();
    resetOAuthTokenCache();
    rmSync(dataDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // Step 4: fallback when nothing exists
  // -------------------------------------------------------------------------

  describe("step 4 (hardcoded fallback)", () => {
    beforeEach(() => {
      // Seal the cwd candidate too, so a stray llm-config.json in the
      // directory vitest runs from can't satisfy step 3.
      vi.spyOn(process, "cwd").mockReturnValue(dataDir);
      resetFallbackWarnings();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      resetFallbackWarnings();
    });

    it("falls back to FALLBACK_TIERS for orchestrator with no config anywhere", () => {
      // No connections-config, no llm-config.json discoverable
      const result = resolveModelForRole("orchestrator");
      expect(result.providerKind).toBe("anthropic");
      expect(result.modelId).toBe("claude-sonnet-4-6");
      expect(result.source).toBe("fallback-default");
    });

    it("warns once per role when falling back", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      resolveModelForRole("orchestrator");
      resolveModelForRole("orchestrator");
      resolveModelForRole("gm-narrator");

      const fallbackWarnings = warn.mock.calls
        .map((args) => String(args[0]))
        .filter((msg) => msg.startsWith("[connections] No config found"));
      expect(fallbackWarnings).toHaveLength(2);
      expect(fallbackWarnings[0]).toContain("role=orchestrator");
      expect(fallbackWarnings[1]).toContain("role=gm-narrator");
    });

    it("falls back when llm-config.json exists but covers neither the role nor its tier", () => {
      const legacyPath = join(dataDir, "legacy.json");
      writeFileSync(
        legacyPath,
        JSON.stringify({
          tiers: { fast: { provider: "anthropic", model: "claude-haiku-4-5" } },
        })
      );
      process.env.RPG_LLM_CONFIG = legacyPath;
      resetConfigCache();

      // orchestrator sits on the creative tier, which the file doesn't cover
      const result = resolveModelForRole("orchestrator");
      expect(result.source).toBe("fallback-default");
      expect(result.modelId).toBe("claude-sonnet-4-6");
    });

    it("falls back to fast tier model for gm-narrator", () => {
      const result = resolveModelForRole("gm-narrator");
      expect(result.providerKind).toBe("anthropic");
      expect(result.modelId).toBe("claude-haiku-4-5");
    });

    it("falls back to fast tier model for player-researcher", () => {
      const result = resolveModelForRole("player-researcher");
      expect(result.modelId).toContain("haiku");
    });

    it("falls back to creative tier for world-generator", () => {
      const result = resolveModelForRole("world-generator");
      // Creative defaults to sonnet
      expect(result.modelId).toContain("sonnet");
    });
  });

  // -------------------------------------------------------------------------
  // Step 3: legacy llm-config.json bridge
  // -------------------------------------------------------------------------

  describe("step 3 (legacy llm-config.json)", () => {
    it("reads from $RPG_LLM_CONFIG when set", () => {
      const legacyPath = join(dataDir, "legacy.json");
      writeFileSync(
        legacyPath,
        JSON.stringify({
          tiers: {
            creative: {
              provider: "openai-compatible",
              model: "llama-3.3-70b",
              baseUrl: "https://gateway.example/v1",
            },
          },
        })
      );
      process.env.RPG_LLM_CONFIG = legacyPath;
      resetConfigCache();

      const result = resolveModelForRole("orchestrator");
      expect(result.providerKind).toBe("openai-compatible");
      expect(result.modelId).toBe("llama-3.3-70b");
      expect(result.baseUrl).toBe("https://gateway.example/v1");
      expect(result.source).toBe("legacy-config");
    });

    it("resolves a role override from llm-config.json with no tier entry", () => {
      const legacyPath = join(dataDir, "legacy.json");
      writeFileSync(
        legacyPath,
        JSON.stringify({
          roles: { orchestrator: { provider: "anthropic", model: "claude-opus-4-6" } },
        })
      );
      process.env.RPG_LLM_CONFIG = legacyPath;
      resetConfigCache();

      const result = resolveModelForRole("orchestrator");
      expect(result.modelId).toBe("claude-opus-4-6");
      expect(result.source).toBe("legacy-config");
    });
  });

  describe("shipped gateway config (config/llm-config.staging.json)", () => {
    // The shipped protoLabs configs map the creative tier to the cheap
    // protolabs/fast model, so moving the orchestrator to the creative tier
    // must not drag the GM down with it: roles.orchestrator pins it to
    // protolabs/smart, as before (#863).
    beforeEach(() => {
      process.env.RPG_LLM_CONFIG = join(REPO_ROOT, "config/llm-config.staging.json");
      resetConfigCache();
    });

    it("keeps the orchestrator on protolabs/smart", () => {
      const result = resolveModelForRole("orchestrator");
      expect(result.source).toBe("legacy-config");
      expect(result.modelId).toBe("protolabs/smart");
    });

    it("puts gm-narrator on protolabs/fast", () => {
      expect(resolveModelForRole("gm-narrator").modelId).toBe("protolabs/fast");
    });

    it("leaves world-generator on the creative tier (protolabs/fast)", () => {
      expect(resolveModelForRole("world-generator").modelId).toBe("protolabs/fast");
    });
  });

  // -------------------------------------------------------------------------
  // Step 2: user tier assignment
  // -------------------------------------------------------------------------

  describe("step 2 (user tier assignment)", () => {
    it("resolves creative tier through a user connection", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "My Anthropic",
              apiKey: "sk-test",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("orchestrator");
      expect(result.source).toBe("user-tier");
      expect(result.connectionId).toBe("c1");
      expect(result.modelId).toBe("claude-opus-4-7");
      expect(result.providerKind).toBe("anthropic");
      expect(result.auth).toEqual({ type: "apiKey", value: "sk-test" });
    });

    it("orchestrator borrows the user's smart tier when creative is unassigned", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "Smart only",
              apiKey: "sk-test",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { smart: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("orchestrator");
      expect(result.source).toBe("user-tier");
      expect(result.connectionId).toBe("c1");
      expect(result.modelId).toBe("claude-opus-4-7");
    });

    it("prefers the role's own tier over a borrowable one", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "Anthropic",
              apiKey: "sk-test",
              availableModels: ["claude-opus-4-7", "claude-sonnet-4-6"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: {
              smart: { connectionId: "c1", modelId: "claude-opus-4-7" },
              creative: { connectionId: "c1", modelId: "claude-sonnet-4-6" },
            },
            roles: {},
          },
        })
      );

      expect(resolveModelForRole("orchestrator").modelId).toBe("claude-sonnet-4-6");
    });

    it("fast roles never borrow a more expensive tier", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "Smart only",
              apiKey: "sk-test",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { smart: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("gm-narrator");
      expect(result.source).not.toBe("user-tier");
      expect(result.modelId).toBe("claude-haiku-4-5");
    });

    it("skips disabled connections (falls through to next step)", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "Disabled",
              apiKey: "sk-test",
              availableModels: ["claude-opus-4-7"],
              enabled: false,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("orchestrator");
      expect(result.source).not.toBe("user-tier");
    });

    it("openai-compatible connections produce openai-compatible providerKind", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "gateway",
              kind: "openai-compatible",
              name: "Protolabs",
              baseUrl: "https://api.proto-labs.ai/v1",
              apiKey: "sk-gw",
              availableModels: ["llama-3.3-70b"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { fast: { connectionId: "gateway", modelId: "llama-3.3-70b" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("player-researcher");
      expect(result.providerKind).toBe("openai-compatible");
      expect(result.baseUrl).toBe("https://api.proto-labs.ai/v1");
      expect(result.auth).toEqual({ type: "apiKey", value: "sk-gw" });
    });
  });

  // -------------------------------------------------------------------------
  // Step 1: per-role override beats tier
  // -------------------------------------------------------------------------

  describe("step 1 (per-role override)", () => {
    it("role override wins over tier assignment", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "Tier",
              apiKey: "sk-tier",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
            {
              id: "c2",
              kind: "openai-compatible",
              name: "Override",
              baseUrl: "https://gateway/v1",
              apiKey: "sk-override",
              availableModels: ["mixtral-8x7b"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: { "world-generator": { connectionId: "c2", modelId: "mixtral-8x7b" } },
          },
        })
      );

      const orchestrator = resolveModelForRole("orchestrator");
      const worldGen = resolveModelForRole("world-generator");

      // Both share the creative-tier path, but world-generator has an override
      expect(orchestrator.source).not.toBe("user-role-override");
      expect(worldGen.source).toBe("user-role-override");
      expect(worldGen.connectionId).toBe("c2");
      expect(worldGen.modelId).toBe("mixtral-8x7b");
      expect(worldGen.providerKind).toBe("openai-compatible");
    });
  });

  // -------------------------------------------------------------------------
  // anthropic-oauth wiring
  // -------------------------------------------------------------------------

  describe("anthropic-oauth", () => {
    it("emits oauth-2025-04-20 beta header even when token cannot be resolved", () => {
      // Hermetic OAuth: pin oauthSource to "claude-cli" so the macOS
      // Keychain isn't probed (skips the `security` execSync), and point
      // $HOME at the per-test tmpdir so the credentials-file lookup
      // can't pick up the dev's real ~/.claude/.credentials.json. The
      // OAuth cache is reset in beforeEach. With both sources sealed
      // off, auth.type === "none" is the deterministic outcome.
      process.env.HOME = dataDir;

      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "claude-oauth",
              kind: "anthropic-oauth",
              name: "Claude Code",
              oauthSource: "claude-cli",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "claude-oauth", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("orchestrator");
      expect(result.providerKind).toBe("anthropic");
      expect(result.headers?.["anthropic-beta"]).toBe("oauth-2025-04-20");
      expect(result.auth.type).toBe("none");
    });
  });

  // -------------------------------------------------------------------------
  // Cache + persistence
  // -------------------------------------------------------------------------

  describe("persistence", () => {
    it("save then load roundtrips", () => {
      const config = ConnectionsConfigSchema.parse({
        connections: [
          {
            id: "c1",
            kind: "anthropic",
            name: "Test",
            apiKey: "sk-x",
            availableModels: ["m"],
            enabled: true,
          },
        ],
        assignment: { tiers: {}, roles: {} },
      });
      saveConnectionsConfig(config);
      resetConnectionsCache();
      const loaded = loadConnectionsConfig();
      expect(loaded?.connections[0].id).toBe("c1");
    });

    it("returns null when file does not exist", () => {
      const loaded = loadConnectionsConfig();
      expect(loaded).toBeNull();
    });

    it("re-reads disk after a miss when the file is later created", () => {
      // Fresh process state — no file present yet.
      expect(loadConnectionsConfig()).toBeNull();

      // File appears (e.g. user just hit save in the settings UI). Use the
      // public save API which also populates the cache, then reset the cache
      // to simulate a fresh load and verify the on-disk file is found.
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "late",
              kind: "anthropic",
              name: "Late",
              apiKey: "sk-x",
              availableModels: ["m"],
              enabled: true,
            },
          ],
          assignment: { tiers: {}, roles: {} },
        })
      );
      resetConnectionsCache();
      const loaded = loadConnectionsConfig();
      expect(loaded?.connections[0].id).toBe("late");
    });

    it("persists with owner-only file permissions (0o600)", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "T",
              apiKey: "sk-secret",
              availableModels: ["m"],
              enabled: true,
            },
          ],
          assignment: { tiers: {}, roles: {} },
        })
      );
      const stat = statSync(join(dataDir, "llm-connections.json"));
      // mask off the file-type bits, leaving just the permission bits
      expect(stat.mode & 0o777).toBe(0o600);
    });
  });

  // -------------------------------------------------------------------------
  // Schema validation
  // -------------------------------------------------------------------------

  describe("schema validation", () => {
    it("rejects openai-compatible connection without baseUrl", () => {
      // Missing baseUrl would silently route to api.openai.com — must fail
      // at validation, not at request time.
      expect(() =>
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "bad",
              kind: "openai-compatible",
              name: "No URL",
              apiKey: "sk-x",
              availableModels: ["m"],
              enabled: true,
            },
          ],
          assignment: { tiers: {}, roles: {} },
        })
      ).toThrow();
    });

    it("rejects when only apiKeyRef is set (secret store not implemented)", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "ref-only",
              kind: "anthropic",
              name: "Ref-only",
              // apiKeyRef set, apiKey absent — would silently fall back to
              // ambient env credentials in the buggy version.
              apiKeyRef: "kr-secret-1",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "ref-only", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      // Resolver should throw rather than return auth=none.
      expect(() => resolveModelForRole("orchestrator")).toThrow(/apiKeyRef.*not yet implemented/i);
    });

    it("accepts anthropic and anthropic-oauth without baseUrl", () => {
      expect(() =>
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "a1",
              kind: "anthropic",
              name: "A",
              apiKey: "sk-x",
              availableModels: ["m"],
              enabled: true,
            },
            {
              id: "a2",
              kind: "anthropic-oauth",
              name: "B",
              availableModels: ["m"],
              enabled: true,
            },
          ],
          assignment: { tiers: {}, roles: {} },
        })
      ).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // modelId override from caller
  // -------------------------------------------------------------------------

  describe("ResolveOptions.modelId", () => {
    it("overrides the resolved modelId at every level", () => {
      saveConnectionsConfig(
        ConnectionsConfigSchema.parse({
          connections: [
            {
              id: "c1",
              kind: "anthropic",
              name: "T",
              apiKey: "sk-x",
              availableModels: ["claude-opus-4-7"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: { creative: { connectionId: "c1", modelId: "claude-opus-4-7" } },
            roles: {},
          },
        })
      );

      const result = resolveModelForRole("orchestrator", { modelId: "explicit-model" });
      expect(result.modelId).toBe("explicit-model");
      expect(result.connectionId).toBe("c1"); // connection still resolved from tier
    });
  });
});
