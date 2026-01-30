/**
 * Tests for LLM configuration
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getModelForRole,
  getRoleConfig,
  listRoles,
  RPG_ROLE_DEFAULTS,
  DEFAULT_MODELS,
  ModelOptionsSchema,
  type RPGAgentRole,
} from "../config/llm-config.js";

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
        "gm-researcher",
        "player-researcher",
        "world-generator",
        "deep-roleplay",
        "ai-player",
        "combat-narrator",
        "scene-framer",
      ];

      for (const role of expectedRoles) {
        expect(RPG_ROLE_DEFAULTS[role]).toBeDefined();
        expect(RPG_ROLE_DEFAULTS[role].category).toBeDefined();
        expect(RPG_ROLE_DEFAULTS[role].temperature).toBeTypeOf("number");
        expect(RPG_ROLE_DEFAULTS[role].description).toBeTypeOf("string");
      }
    });

    it("should use fast category for researcher roles", () => {
      expect(RPG_ROLE_DEFAULTS["gm-researcher"].category).toBe("fast");
      expect(RPG_ROLE_DEFAULTS["player-researcher"].category).toBe("fast");
    });

    it("should use smart category for main orchestrator", () => {
      expect(RPG_ROLE_DEFAULTS.orchestrator.category).toBe("smart");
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

    it("should use Sonnet for smart and creative categories", () => {
      expect(DEFAULT_MODELS.smart).toContain("sonnet");
      expect(DEFAULT_MODELS.creative).toContain("sonnet");
    });
  });

  describe("getRoleConfig", () => {
    it("should return config for valid role", () => {
      const config = getRoleConfig("orchestrator");
      expect(config).toEqual(RPG_ROLE_DEFAULTS.orchestrator);
    });

    it("should return config with all required fields", () => {
      const config = getRoleConfig("gm-researcher");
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

    it("should respect environment variable overrides for category", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";
      process.env.RPG_MODEL_FAST = "claude-3-opus-20240229";

      const model = getModelForRole("gm-researcher");
      // The model ID should be the override
      expect((model as unknown as { model: string }).model).toBe(
        "claude-3-opus-20240229"
      );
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
      expect((model as unknown as { model: string }).model).toBe(
        "claude-opus-4-20250514"
      );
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

      expect(() =>
        getModelForRole("orchestrator", { temperature: 1.5 })
      ).toThrow();
      expect(() =>
        getModelForRole("orchestrator", { temperature: -0.1 })
      ).toThrow();
    });

    it("should throw on invalid maxTokens", () => {
      process.env.ANTHROPIC_API_KEY = "test-key";

      expect(() =>
        getModelForRole("orchestrator", { maxTokens: 0 })
      ).toThrow();
      expect(() =>
        getModelForRole("orchestrator", { maxTokens: -100 })
      ).toThrow();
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
      expect(() =>
        ModelOptionsSchema.parse({ temperature: 1.5 })
      ).toThrow();
    });

    it("should reject temperature < 0", () => {
      expect(() =>
        ModelOptionsSchema.parse({ temperature: -0.5 })
      ).toThrow();
    });

    it("should accept edge case temperatures", () => {
      expect(ModelOptionsSchema.parse({ temperature: 0 }).temperature).toBe(0);
      expect(ModelOptionsSchema.parse({ temperature: 1 }).temperature).toBe(1);
    });
  });
});
