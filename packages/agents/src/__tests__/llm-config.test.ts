/**
 * Tests for LLM configuration
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import {
  getModelForRole,
  getRoleConfig,
  listRoles,
  RPG_ROLE_DEFAULTS,
  DEFAULT_MODELS,
  ModelOptionsSchema,
  type RPGAgentRole,
} from "../config/llm-config.js";
import {
  TierConfigSchema,
  LLMConfigSchema,
  FALLBACK_TIERS,
  resolveModelString,
  resetConfigCache,
} from "../config/llm-config-schema.js";

describe("LLM Config", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("RPG_ROLE_DEFAULTS", () => {
    it("should have configuration for all roles", () => {
      const expectedRoles: RPGAgentRole[] = [
        "orchestrator",
        "player-researcher",
        "world-generator",
        "deep-roleplay",
        "ai-player",
        "combat-narrator",
        "scene-framer",
        "ambient-narrator",
        "gm-narrator",
      ];

      for (const role of expectedRoles) {
        expect(RPG_ROLE_DEFAULTS[role]).toBeDefined();
        expect(RPG_ROLE_DEFAULTS[role].category).toBeDefined();
        expect(RPG_ROLE_DEFAULTS[role].temperature).toBeTypeOf("number");
        expect(RPG_ROLE_DEFAULTS[role].description).toBeTypeOf("string");
      }
    });

    it("should use fast category for player-researcher role", () => {
      expect(RPG_ROLE_DEFAULTS["player-researcher"].category).toBe("fast");
    });

    it("should use creative category for main orchestrator", () => {
      expect(RPG_ROLE_DEFAULTS.orchestrator.category).toBe("creative");
      expect(RPG_ROLE_DEFAULTS.orchestrator.temperature).toBe(0.7);
    });

    it("should use fast category for gm-narrator", () => {
      expect(RPG_ROLE_DEFAULTS["gm-narrator"]).toEqual({
        category: "fast",
        temperature: 0.8,
        description: "Frame turn NARRATE prose",
      });
    });

    it("should use creative category for deep-roleplay", () => {
      expect(RPG_ROLE_DEFAULTS["deep-roleplay"].category).toBe("creative");
    });
  });

  describe("DEFAULT_MODELS", () => {
    it("should have models for all categories", () => {
      expect(DEFAULT_MODELS.fast).toBeDefined();
      expect(DEFAULT_MODELS.smart).toBeDefined();
      expect(DEFAULT_MODELS.creative).toBeDefined();
    });

    it("should use Haiku for fast category", () => {
      expect(DEFAULT_MODELS.fast).toContain("haiku");
    });

    it("should use Opus for smart and Sonnet for creative categories", () => {
      expect(DEFAULT_MODELS.smart).toContain("opus");
      expect(DEFAULT_MODELS.creative).toContain("sonnet");
    });
  });

  describe("getRoleConfig", () => {
    it("should return config for valid role", () => {
      const config = getRoleConfig("orchestrator");
      expect(config).toEqual(RPG_ROLE_DEFAULTS.orchestrator);
    });

    it("should return config with all required fields", () => {
      const config = getRoleConfig("player-researcher");
      expect(config.category).toBe("fast");
      expect(config.temperature).toBe(0.3);
      expect(config.description).toContain("lookup");
    });
  });

  describe("listRoles", () => {
    it("should return all roles with configs", () => {
      const roles = listRoles();
      expect(roles.length).toBeGreaterThan(0);

      for (const { role, config } of roles) {
        expect(role).toBeTypeOf("string");
        expect(config.category).toBeDefined();
        expect(config.temperature).toBeTypeOf("number");
      }
    });
  });

  describe("getModelForRole", () => {
    beforeEach(() => {
      resetConfigCache();
    });

    it("should return ChatAnthropic instance", () => {
      // Mock the API key to avoid validation errors
      process.env.ANTHROPIC_API_KEY = "test-key";

      const model = getModelForRole("orchestrator");
      expect(model).toBeDefined();
      expect(model.constructor.name).toBe("ChatAnthropic");
    });

    it("should apply temperature from role defaults", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      const model = getModelForRole("deep-roleplay");
      // Temperature is set on the model instance
      expect((model as unknown as { temperature: number }).temperature).toBe(0.9);
    });

    it("should allow temperature override", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      const model = getModelForRole("orchestrator", { temperature: 0.5 });
      expect((model as unknown as { temperature: number }).temperature).toBe(0.5);
    });

    it("should respect role-specific environment variable for category override", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";
      process.env.RPG_MODEL_PLAYER_RESEARCHER = "claude-3-opus-20240229";

      const model = getModelForRole("player-researcher");
      // The model ID should be the role-specific override
      expect((model as unknown as { model: string }).model).toBe("claude-3-opus-20240229");
    });

    it("should respect role-specific environment variable", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";
      process.env.RPG_MODEL_ORCHESTRATOR = "custom-model";

      const model = getModelForRole("orchestrator");
      expect((model as unknown as { model: string }).model).toBe("custom-model");
    });

    it("should allow explicit modelId override", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      const model = getModelForRole("orchestrator", {
        modelId: "claude-opus-4-20250514",
      });
      expect((model as unknown as { model: string }).model).toBe("claude-opus-4-20250514");
    });

    it("modelId should take priority over env vars", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";
      process.env.RPG_MODEL_ORCHESTRATOR = "env-model";

      const model = getModelForRole("orchestrator", {
        modelId: "explicit-model",
      });
      expect((model as unknown as { model: string }).model).toBe("explicit-model");
    });

    it("should throw on invalid temperature", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      expect(() => getModelForRole("orchestrator", { temperature: 1.5 })).toThrow();
      expect(() => getModelForRole("orchestrator", { temperature: -0.1 })).toThrow();
    });

    it("should throw on invalid maxTokens", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      expect(() => getModelForRole("orchestrator", { maxTokens: 0 })).toThrow();
      expect(() => getModelForRole("orchestrator", { maxTokens: -100 })).toThrow();
    });

    it("should produce non-ChatAnthropic model for openai-compatible config", () => {
      const tmpConfigPath = "/tmp/llm-config-openai-test.json";
      writeFileSync(
        tmpConfigPath,
        JSON.stringify({
          tiers: {
            fast: {
              provider: "openai-compatible",
              model: "llama3-8b-8192",
              baseUrl: "https://api.groq.com/openai/v1",
            },
          },
        })
      );
      process.env.RPG_LLM_CONFIG = tmpConfigPath;
      resetConfigCache();
      try {
        process.env.OPENAI_API_KEY = "test-key";
        const model = getModelForRole("player-researcher");
        expect(model.constructor.name).not.toBe("ChatAnthropic");
      } finally {
        delete process.env.RPG_LLM_CONFIG;
        delete process.env.OPENAI_API_KEY;
        resetConfigCache();
        try {
          unlinkSync(tmpConfigPath);
        } catch {
          // ignore
        }
      }
    });

    it("should use model ID from role override in config", () => {
      const tmpConfigPath = "/tmp/llm-config-role-override-test.json";
      writeFileSync(
        tmpConfigPath,
        JSON.stringify({
          roles: {
            orchestrator: {
              provider: "anthropic",
              model: "claude-opus-special-override",
            },
          },
        })
      );
      process.env.RPG_LLM_CONFIG = tmpConfigPath;
      resetConfigCache();
      try {
        process.env.ANTHROPIC_API_KEY = "test-key";
        const model = getModelForRole("orchestrator");
        expect((model as unknown as { model: string }).model).toBe("claude-opus-special-override");
      } finally {
        delete process.env.RPG_LLM_CONFIG;
        resetConfigCache();
        try {
          unlinkSync(tmpConfigPath);
        } catch {
          // ignore
        }
      }
    });

    it("should use creative category for world-generator", () => {
      expect(RPG_ROLE_DEFAULTS["world-generator"].category).toBe("creative");
    });

    it("should use creative category for combat-narrator", () => {
      expect(RPG_ROLE_DEFAULTS["combat-narrator"].category).toBe("creative");
    });

    it("should use creative category for scene-framer", () => {
      expect(RPG_ROLE_DEFAULTS["scene-framer"].category).toBe("creative");
    });
  });

  describe("ModelOptionsSchema", () => {
    it("should validate valid options", () => {
      const result = ModelOptionsSchema.parse({
        modelId: "custom-model",
        temperature: 0.7,
        maxTokens: 4096,
        apiKey: "sk-test",
      });
      expect(result.modelId).toBe("custom-model");
      expect(result.temperature).toBe(0.7);
    });

    it("should accept empty object", () => {
      const result = ModelOptionsSchema.parse({});
      expect(result).toEqual({});
    });

    it("should reject temperature > 1", () => {
      expect(() => ModelOptionsSchema.parse({ temperature: 1.5 })).toThrow();
    });

    it("should reject temperature < 0", () => {
      expect(() => ModelOptionsSchema.parse({ temperature: -0.5 })).toThrow();
    });

    it("should accept edge case temperatures", () => {
      expect(ModelOptionsSchema.parse({ temperature: 0 }).temperature).toBe(0);
      expect(ModelOptionsSchema.parse({ temperature: 1 }).temperature).toBe(1);
    });
  });
});

describe("LLM Config Schema", () => {
  describe("TierConfigSchema", () => {
    it("should accept valid anthropic config", () => {
      const result = TierConfigSchema.parse({
        provider: "anthropic",
        model: "claude-haiku-4-5",
      });
      expect(result.provider).toBe("anthropic");
      expect(result.model).toBe("claude-haiku-4-5");
    });

    it("should accept valid openai-compatible config with baseUrl", () => {
      const result = TierConfigSchema.parse({
        provider: "openai-compatible",
        model: "llama3-8b-8192",
        baseUrl: "https://api.groq.com/openai/v1",
      });
      expect(result.provider).toBe("openai-compatible");
      expect(result.model).toBe("llama3-8b-8192");
      expect(result.baseUrl).toBe("https://api.groq.com/openai/v1");
    });

    it("should accept optional fields temperature, maxTokens, headers", () => {
      const result = TierConfigSchema.parse({
        provider: "anthropic",
        model: "claude-sonnet-4-6",
        temperature: 0.8,
        maxTokens: 4096,
        headers: { "X-Custom": "value" },
      });
      expect(result.temperature).toBe(0.8);
      expect(result.maxTokens).toBe(4096);
      expect(result.headers).toEqual({ "X-Custom": "value" });
    });

    it("should reject invalid provider", () => {
      expect(() => TierConfigSchema.parse({ provider: "google", model: "gemini" })).toThrow();
    });

    it("should reject temperature above 2", () => {
      expect(() =>
        TierConfigSchema.parse({
          provider: "anthropic",
          model: "claude-haiku-4-5",
          temperature: 2.1,
        })
      ).toThrow();
    });

    it("should reject non-positive maxTokens", () => {
      expect(() =>
        TierConfigSchema.parse({ provider: "anthropic", model: "claude-haiku-4-5", maxTokens: 0 })
      ).toThrow();
    });
  });

  describe("LLMConfigSchema", () => {
    it("should accept full config with all tiers and roles", () => {
      const result = LLMConfigSchema.parse({
        tiers: {
          fast: { provider: "anthropic", model: "claude-haiku-4-5" },
          smart: { provider: "anthropic", model: "claude-opus-4-6" },
          creative: { provider: "anthropic", model: "claude-sonnet-4-6" },
        },
        roles: {
          orchestrator: {
            provider: "openai-compatible",
            model: "llama3-70b",
            baseUrl: "https://api.groq.com/openai/v1",
          },
        },
      });
      expect(result.tiers?.fast?.model).toBe("claude-haiku-4-5");
      expect(result.roles?.orchestrator?.provider).toBe("openai-compatible");
    });

    it("should accept partial tiers (only fast defined)", () => {
      const result = LLMConfigSchema.parse({
        tiers: {
          fast: { provider: "anthropic", model: "claude-haiku-4-5" },
        },
      });
      expect(result.tiers?.fast?.model).toBe("claude-haiku-4-5");
      expect(result.tiers?.smart).toBeUndefined();
    });

    it("should accept role overrides only", () => {
      const result = LLMConfigSchema.parse({
        roles: {
          "world-generator": {
            provider: "openai-compatible",
            model: "mixtral-8x7b",
            baseUrl: "https://api.groq.com/openai/v1",
          },
        },
      });
      expect(result.roles?.["world-generator"]?.model).toBe("mixtral-8x7b");
    });

    it("should accept empty config object", () => {
      const result = LLMConfigSchema.parse({});
      expect(result).toEqual({});
    });
  });

  describe("FALLBACK_TIERS", () => {
    it("should have all three tiers defined", () => {
      expect(FALLBACK_TIERS.fast).toBeDefined();
      expect(FALLBACK_TIERS.smart).toBeDefined();
      expect(FALLBACK_TIERS.creative).toBeDefined();
    });

    it("should all use anthropic provider", () => {
      expect(FALLBACK_TIERS.fast.provider).toBe("anthropic");
      expect(FALLBACK_TIERS.smart.provider).toBe("anthropic");
      expect(FALLBACK_TIERS.creative.provider).toBe("anthropic");
    });

    it("should use haiku for fast tier", () => {
      expect(FALLBACK_TIERS.fast.model).toContain("haiku");
    });

    it("should use opus for smart tier", () => {
      expect(FALLBACK_TIERS.smart.model).toContain("opus");
    });

    it("should use sonnet for creative tier", () => {
      expect(FALLBACK_TIERS.creative.model).toContain("sonnet");
    });
  });

  describe("resolveModelString", () => {
    const tmpConfigPath = join("/tmp", "test-llm-config.json");

    beforeEach(() => {
      resetConfigCache();
    });

    afterEach(() => {
      resetConfigCache();
      try {
        unlinkSync(tmpConfigPath);
      } catch {
        // File may not exist
      }
    });

    it("should return anthropic:* by default for orchestrator", () => {
      const result = resolveModelString("orchestrator");
      expect(result).toMatch(/^anthropic:/);
    });

    it("should return anthropic:* by default for all roles", () => {
      const roles = [
        "orchestrator",
        "player-researcher",
        "world-generator",
        "deep-roleplay",
        "ai-player",
        "combat-narrator",
        "scene-framer",
      ];
      for (const role of roles) {
        const result = resolveModelString(role);
        expect(result).toMatch(/^anthropic:/);
      }
    });

    it("should return openai:* when tier configured with openai-compatible", () => {
      writeFileSync(
        tmpConfigPath,
        JSON.stringify({
          tiers: {
            creative: {
              provider: "openai-compatible",
              model: "llama3-70b-8192",
              baseUrl: "https://api.groq.com/openai/v1",
            },
          },
        })
      );
      // orchestrator uses creative tier
      const result = resolveModelString("orchestrator", tmpConfigPath);
      expect(result).toMatch(/^openai:/);
      expect(result).toBe("openai:llama3-70b-8192");
    });

    it("should return openai:* when role override configured with openai-compatible", () => {
      writeFileSync(
        tmpConfigPath,
        JSON.stringify({
          roles: {
            "world-generator": {
              provider: "openai-compatible",
              model: "mixtral-8x7b-32768",
              baseUrl: "https://api.groq.com/openai/v1",
            },
          },
        })
      );
      const result = resolveModelString("world-generator", tmpConfigPath);
      expect(result).toMatch(/^openai:/);
      expect(result).toBe("openai:mixtral-8x7b-32768");
    });
  });
});
