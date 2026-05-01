# Multi-Provider LLM Configuration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow each LLM tier (fast/smart/creative) and individual roles to use different providers (Anthropic, Groq, Ollama, vLLM) via a `llm-config.json` file.

**Architecture:** A two-level config system (tier defaults + per-role overrides) resolves which provider and model to use. Two provider types (`anthropic` and `openai-compatible`) cover all target endpoints. The config file is loaded once, cached, and merged with hardcoded fallbacks. Both the LangChain layer (packages/agents) and Vercel AI SDK layer (apps/web) read the same config.

**Tech Stack:** Zod (schema validation), `@langchain/anthropic` + `@langchain/openai` (LangChain side), `@ai-sdk/anthropic` + `@ai-sdk/openai` (Vercel AI SDK side), vitest (tests)

**Spec:** `docs/superpowers/specs/2026-03-24-multi-provider-llm-config-design.md`

---

## File Structure

| File                                                  | Action | Responsibility                                                        |
| ----------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `packages/agents/src/config/llm-config-schema.ts`     | Create | Zod schema, types, config loader                                      |
| `packages/agents/src/config/llm-config.ts`            | Modify | Use config loader, return `BaseChatModel`, add `resolveModelString()` |
| `packages/agents/src/config/index.ts`                 | Modify | Re-export new schema types                                            |
| `packages/agents/src/subagents/llm-subagents.ts`      | Modify | Replace hardcoded model strings with `resolveModelString()`           |
| `packages/agents/src/subagents/content-generator.ts`  | Modify | Replace hardcoded model string with `resolveModelString()`            |
| `packages/agents/src/rpg-deep-agent.ts`               | Modify | Replace hardcoded model strings with `resolveModelString()`           |
| `packages/agents/src/world-gen-agent.ts`              | Modify | Replace hardcoded model string with `resolveModelString()`            |
| `packages/agents/src/graph/world-gen-nodes.ts`        | Modify | Replace `getModel()` to use `getModelForRole()`                       |
| `apps/web/src/lib/ai-provider.ts`                     | Modify | Multi-provider support, rename to `getModel()`                        |
| `packages/agents/src/__tests__/llm-config.test.ts`    | Modify | Tests for schema, resolution, both providers                          |
| `packages/agents/src/__tests__/llm-subagents.test.ts` | Modify | Update model string expectations                                      |
| `llm-config.example.json`                             | Create | Committed example config                                              |
| `.gitignore`                                          | Modify | Add `llm-config.json`                                                 |

---

### Task 1: Config Schema and Loader

**Files:**

- Create: `packages/agents/src/config/llm-config-schema.ts`
- Test: `packages/agents/src/__tests__/llm-config.test.ts`

- [ ] **Step 1: Write failing tests for schema validation**

Add a new `describe("LLMConfigSchema")` block at the end of `packages/agents/src/__tests__/llm-config.test.ts`:

```typescript
import { writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import {
  LLMConfigSchema,
  TierConfigSchema,
  loadLLMConfig,
  resetConfigCache,
  resolveModelString,
  type LLMConfig,
  type TierConfig,
  FALLBACK_TIERS,
} from "../config/llm-config-schema.js";

describe("LLMConfigSchema", () => {
  describe("TierConfigSchema", () => {
    it("should validate a valid anthropic tier", () => {
      const tier = TierConfigSchema.parse({
        provider: "anthropic",
        model: "claude-opus-4-6",
      });
      expect(tier.provider).toBe("anthropic");
      expect(tier.model).toBe("claude-opus-4-6");
    });

    it("should validate an openai-compatible tier with baseUrl", () => {
      const tier = TierConfigSchema.parse({
        provider: "openai-compatible",
        model: "llama-3.3-70b-versatile",
        baseUrl: "https://api.groq.com/openai/v1",
      });
      expect(tier.provider).toBe("openai-compatible");
      expect(tier.baseUrl).toBe("https://api.groq.com/openai/v1");
    });

    it("should accept optional temperature, maxTokens, headers", () => {
      const tier = TierConfigSchema.parse({
        provider: "anthropic",
        model: "claude-sonnet-4-6",
        temperature: 0.85,
        maxTokens: 8192,
        headers: { "X-Custom": "value" },
      });
      expect(tier.temperature).toBe(0.85);
      expect(tier.maxTokens).toBe(8192);
      expect(tier.headers).toEqual({ "X-Custom": "value" });
    });

    it("should reject invalid provider", () => {
      expect(() => TierConfigSchema.parse({ provider: "google", model: "gemini" })).toThrow();
    });
  });

  describe("LLMConfigSchema", () => {
    it("should validate a full config", () => {
      const config = LLMConfigSchema.parse({
        tiers: {
          fast: { provider: "anthropic", model: "claude-haiku-4-5" },
          smart: { provider: "anthropic", model: "claude-opus-4-6" },
          creative: { provider: "anthropic", model: "claude-sonnet-4-6" },
        },
      });
      expect(config.tiers?.fast?.model).toBe("claude-haiku-4-5");
    });

    it("should allow partial tiers", () => {
      const config = LLMConfigSchema.parse({
        tiers: {
          fast: {
            provider: "openai-compatible",
            model: "llama-3.3-70b",
            baseUrl: "https://api.groq.com/openai/v1",
          },
        },
      });
      expect(config.tiers?.fast).toBeDefined();
      expect(config.tiers?.smart).toBeUndefined();
    });

    it("should allow role overrides", () => {
      const config = LLMConfigSchema.parse({
        tiers: {
          smart: { provider: "anthropic", model: "claude-opus-4-6" },
        },
        roles: {
          "scene-framer": {
            provider: "anthropic",
            model: "claude-opus-4-6",
          },
        },
      });
      expect(config.roles?.["scene-framer"]?.model).toBe("claude-opus-4-6");
    });

    it("should accept empty config", () => {
      const config = LLMConfigSchema.parse({});
      expect(config).toEqual({});
    });
  });

  describe("resolveModelString", () => {
    beforeEach(() => {
      resetConfigCache();
    });

    it("should return anthropic:model for default config", () => {
      const result = resolveModelString("orchestrator");
      expect(result).toMatch(/^anthropic:/);
    });

    it("should return openai:model for openai-compatible provider", () => {
      const configPath = join(process.cwd(), "llm-config.test.json");
      writeFileSync(
        configPath,
        JSON.stringify({
          tiers: {
            fast: {
              provider: "openai-compatible",
              model: "llama-3.3-70b",
              baseUrl: "https://api.groq.com/openai/v1",
            },
          },
        })
      );
      process.env.RPG_LLM_CONFIG = configPath;
      resetConfigCache();

      try {
        const result = resolveModelString("player-researcher");
        expect(result).toBe("openai:llama-3.3-70b");
      } finally {
        unlinkSync(configPath);
        delete process.env.RPG_LLM_CONFIG;
        resetConfigCache();
      }
    });
  });

  describe("FALLBACK_TIERS", () => {
    it("should define all three tiers", () => {
      expect(FALLBACK_TIERS.fast).toBeDefined();
      expect(FALLBACK_TIERS.smart).toBeDefined();
      expect(FALLBACK_TIERS.creative).toBeDefined();
    });

    it("should default to anthropic provider", () => {
      expect(FALLBACK_TIERS.fast.provider).toBe("anthropic");
      expect(FALLBACK_TIERS.smart.provider).toBe("anthropic");
      expect(FALLBACK_TIERS.creative.provider).toBe("anthropic");
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/agents test -- --run llm-config`
Expected: FAIL — `llm-config-schema.js` does not exist

- [ ] **Step 3: Implement the config schema and loader**

Create `packages/agents/src/config/llm-config-schema.ts`:

```typescript
/**
 * LLM Config Schema
 *
 * Zod schema and loader for llm-config.json.
 * Supports two provider types and two-level resolution (tier + role).
 */

import { z } from "zod";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

export const ProviderTypeSchema = z.enum(["anthropic", "openai-compatible"]);
export type ProviderType = z.infer<typeof ProviderTypeSchema>;

export const TierConfigSchema = z.object({
  provider: ProviderTypeSchema,
  model: z.string(),
  baseUrl: z.string().url().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().positive().optional(),
  headers: z.record(z.string()).optional(),
});
export type TierConfig = z.infer<typeof TierConfigSchema>;

export const LLMConfigSchema = z.object({
  tiers: z
    .object({
      fast: TierConfigSchema.optional(),
      smart: TierConfigSchema.optional(),
      creative: TierConfigSchema.optional(),
    })
    .optional(),
  roles: z.record(TierConfigSchema).optional(),
});
export type LLMConfig = z.infer<typeof LLMConfigSchema>;

export const FALLBACK_TIERS: Record<string, TierConfig> = {
  fast: { provider: "anthropic", model: "claude-haiku-4-5" },
  smart: { provider: "anthropic", model: "claude-opus-4-6" },
  creative: { provider: "anthropic", model: "claude-sonnet-4-6" },
};

let cachedConfig: LLMConfig | null | undefined;

/**
 * Load and validate llm-config.json.
 * Checks: $RPG_LLM_CONFIG > $RPG_MCP_DATA_DIR/llm-config.json > ./llm-config.json
 * Returns null if no config file found (use FALLBACK_TIERS).
 * Caches result for process lifetime.
 */
export function loadLLMConfig(configPath?: string): LLMConfig | null {
  if (cachedConfig !== undefined) return cachedConfig;

  const paths = [
    configPath,
    process.env.RPG_LLM_CONFIG,
    process.env.RPG_MCP_DATA_DIR
      ? join(process.env.RPG_MCP_DATA_DIR, "llm-config.json")
      : undefined,
    join(process.cwd(), "llm-config.json"),
  ].filter(Boolean) as string[];

  for (const p of paths) {
    if (existsSync(p)) {
      try {
        const raw = readFileSync(p, "utf-8");
        const parsed = JSON.parse(raw);
        const validated = LLMConfigSchema.parse(parsed);
        cachedConfig = validated;
        console.log(`[llm-config] Loaded from ${p}`);
        return cachedConfig;
      } catch (err) {
        console.warn(`[llm-config] Invalid config at ${p}, using fallbacks:`, err);
      }
    }
  }

  cachedConfig = null;
  return null;
}

/**
 * Reset cached config (for testing)
 */
export function resetConfigCache(): void {
  cachedConfig = undefined;
}

/**
 * Resolve the effective TierConfig for a given role and category.
 *
 * Resolution: config role > config tier > fallback tier
 * Model ID can be further overridden by env vars (handled by caller).
 */
export function resolveTierConfig(role: string, category: string): TierConfig {
  const config = loadLLMConfig();
  const roleOverride = config?.roles?.[role];
  if (roleOverride) return roleOverride;

  const tierConfig = config?.tiers?.[category as keyof NonNullable<LLMConfig["tiers"]>];
  if (tierConfig) return tierConfig;

  return FALLBACK_TIERS[category] ?? FALLBACK_TIERS.smart;
}

/**
 * Resolve model ID using the full priority chain.
 * Resolution: options.modelId > env role > config (role/tier) > env tier > fallback
 */
export function resolveModelId(
  role: string,
  category: string,
  tierConfig: TierConfig,
  modelIdOverride?: string
): string {
  const roleEnvKey = `RPG_MODEL_${role.toUpperCase().replace(/-/g, "_")}`;
  const categoryEnvKey = `RPG_MODEL_${category.toUpperCase()}`;
  return (
    modelIdOverride ||
    process.env[roleEnvKey] ||
    tierConfig.model ||
    process.env[categoryEnvKey] ||
    FALLBACK_TIERS[category]?.model ||
    "claude-sonnet-4-6"
  );
}

// Role-to-category mapping (imported from llm-config.ts at runtime,
// but declared here to avoid circular deps — kept in sync by tests)
const ROLE_CATEGORIES: Record<string, string> = {
  orchestrator: "smart",
  "player-researcher": "fast",
  "world-generator": "creative",
  "deep-roleplay": "creative",
  "ai-player": "smart",
  "combat-narrator": "creative",
  "scene-framer": "creative",
};

/**
 * Resolve the model string in "provider:model" format for LangGraph/deepagents.
 * Maps config provider "openai-compatible" to prefix "openai".
 * Single-param: looks up category from role internally.
 */
export function resolveModelString(role: string): string {
  const category = ROLE_CATEGORIES[role] ?? "smart";
  const tierConfig = resolveTierConfig(role, category);
  const modelId = resolveModelId(role, category, tierConfig);
  const prefix = tierConfig.provider === "openai-compatible" ? "openai" : "anthropic";
  return `${prefix}:${modelId}`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/agents test -- --run llm-config`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/agents/src/config/llm-config-schema.ts packages/agents/src/__tests__/llm-config.test.ts
git commit -m "feat: add llm-config schema, loader, and resolution functions"
```

---

### Task 2: Update `getModelForRole()` to Support Both Providers

**Files:**

- Modify: `packages/agents/src/config/llm-config.ts`
- Test: `packages/agents/src/__tests__/llm-config.test.ts`

- [ ] **Step 1: Write failing tests for multi-provider resolution**

Add to `packages/agents/src/__tests__/llm-config.test.ts`, inside the existing `describe("getModelForRole")`:

```typescript
import { resetConfigCache } from "../config/llm-config-schema.js";
import { writeFileSync, unlinkSync } from "fs";
import { join } from "path";

// Add these tests inside the existing getModelForRole describe block:

it("should return BaseChatModel for openai-compatible provider", () => {
  const configPath = join(process.cwd(), "llm-config.test.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      tiers: {
        fast: {
          provider: "openai-compatible",
          model: "llama-3.3-70b",
          baseUrl: "http://localhost:11434/v1",
        },
      },
    })
  );
  process.env.RPG_LLM_CONFIG = configPath;
  resetConfigCache();

  try {
    const model = getModelForRole("player-researcher");
    expect(model).toBeDefined();
    // Should NOT be ChatAnthropic
    expect(model.constructor.name).not.toBe("ChatAnthropic");
  } finally {
    unlinkSync(configPath);
    delete process.env.RPG_LLM_CONFIG;
    resetConfigCache();
  }
});

it("should respect role override from config", () => {
  const configPath = join(process.cwd(), "llm-config.test.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      tiers: {
        smart: { provider: "anthropic", model: "claude-opus-4-6" },
      },
      roles: {
        orchestrator: { provider: "anthropic", model: "claude-sonnet-4-6" },
      },
    })
  );
  process.env.RPG_LLM_CONFIG = configPath;
  process.env.ANTHROPIC_API_KEY = "test-key";
  resetConfigCache();

  try {
    const model = getModelForRole("orchestrator");
    expect((model as unknown as { model: string }).model).toBe("claude-sonnet-4-6");
  } finally {
    unlinkSync(configPath);
    delete process.env.RPG_LLM_CONFIG;
    resetConfigCache();
  }
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/agents test -- --run llm-config`
Expected: FAIL — `getModelForRole` still always returns `ChatAnthropic`

- [ ] **Step 3: Update `getModelForRole()` implementation**

Modify `packages/agents/src/config/llm-config.ts`:

1. Change import from `ChatAnthropic` only to include `ChatOpenAI` and `BaseChatModel`:

```typescript
import { ChatAnthropic } from "@langchain/anthropic";
import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { z } from "zod";
import {
  resolveTierConfig,
  resolveModelId,
  resolveModelString,
  FALLBACK_TIERS,
  type TierConfig,
} from "./llm-config-schema.js";
```

2. Update role-to-tier mapping (world-generator, combat-narrator, scene-framer → creative):

```typescript
export const RPG_ROLE_DEFAULTS: Record<RPGAgentRole, RoleConfig> = {
  orchestrator: {
    category: "smart",
    temperature: 0.7,
    description: "Main GM narrative generation and session flow",
  },
  "player-researcher": {
    category: "fast",
    temperature: 0.3,
    description: "Player-safe lookups (no spoilers or secrets)",
  },
  "world-generator": {
    category: "creative",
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
    category: "creative",
    temperature: 0.7,
    description: "Combat action descriptions",
  },
  "scene-framer": {
    category: "creative",
    temperature: 0.75,
    description: "Scene opening descriptions and atmosphere",
  },
};
```

3. Replace `getModelForRole()` body — return type becomes `BaseChatModel`:

```typescript
export function getModelForRole(role: RPGAgentRole, options?: ModelOptions): BaseChatModel {
  const validatedOptions = options ? ModelOptionsSchema.parse(options) : undefined;
  const roleConfig = RPG_ROLE_DEFAULTS[role];
  const tierConfig = resolveTierConfig(role, roleConfig.category);

  // Use shared resolveModelId for consistent priority chain
  const finalModelId = resolveModelId(
    role,
    roleConfig.category,
    tierConfig,
    validatedOptions?.modelId
  );

  const temperature =
    validatedOptions?.temperature ?? tierConfig.temperature ?? roleConfig.temperature;
  const maxTokens = validatedOptions?.maxTokens ?? tierConfig.maxTokens;

  // Resolve API key
  const apiKeyEnvRole = `RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}`;
  const apiKeyEnvTier = `RPG_LLM_API_KEY_${roleConfig.category.toUpperCase()}`;

  if (tierConfig.provider === "openai-compatible") {
    const apiKey =
      validatedOptions?.apiKey ||
      process.env[apiKeyEnvRole] ||
      process.env[apiKeyEnvTier] ||
      process.env.OPENAI_API_KEY ||
      "sk-no-key-required";

    return new ChatOpenAI({
      modelName: finalModelId,
      temperature,
      maxTokens,
      openAIApiKey: apiKey,
      configuration: {
        baseURL: tierConfig.baseUrl,
        defaultHeaders: tierConfig.headers,
      },
    });
  }

  // Default: Anthropic
  const apiKey =
    validatedOptions?.apiKey ||
    process.env[apiKeyEnvRole] ||
    process.env[apiKeyEnvTier] ||
    process.env.ANTHROPIC_API_KEY;

  // Merge baseUrl and headers into a single clientOptions object
  const clientOptions =
    tierConfig.baseUrl || tierConfig.headers
      ? {
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
          ...(tierConfig.headers ? { defaultHeaders: tierConfig.headers } : {}),
        }
      : undefined;

  return new ChatAnthropic({
    model: finalModelId,
    temperature,
    maxTokens,
    anthropicApiKey: apiKey,
    ...(clientOptions ? { clientOptions } : {}),
  });
}
```

4. Re-export `resolveModelString` from this module for convenience:

```typescript
export {
  resolveModelId,
  resolveModelString,
  resolveTierConfig,
  loadLLMConfig,
  resetConfigCache,
} from "./llm-config-schema.js";
```

- [ ] **Step 4: Fix existing tests (some already broken against current code)**

The test `"should use Sonnet for smart and creative categories"` at line 72-75 already fails because `DEFAULT_MODELS.smart` is now `"claude-opus-4-6"`. Fix it:

```typescript
it("should use Opus for smart and Sonnet for creative categories", () => {
  expect(DEFAULT_MODELS.smart).toContain("opus");
  expect(DEFAULT_MODELS.creative).toContain("sonnet");
});
```

The test `"should return ChatAnthropic instance"` at line 106 should accept either type:

```typescript
it("should return a chat model instance", () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  resetConfigCache();
  const model = getModelForRole("orchestrator");
  expect(model).toBeDefined();
  // Default (no config) is Anthropic
  expect(model.constructor.name).toBe("ChatAnthropic");
});
```

Update role mapping tests for the new tier assignments:

```typescript
it("should use creative category for world-generator", () => {
  expect(RPG_ROLE_DEFAULTS["world-generator"].category).toBe("creative");
});

it("should use creative category for combat-narrator", () => {
  expect(RPG_ROLE_DEFAULTS["combat-narrator"].category).toBe("creative");
});

it("should use creative category for scene-framer", () => {
  expect(RPG_ROLE_DEFAULTS["scene-framer"].category).toBe("creative");
});
```

- [ ] **Step 5: Run tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/agents test -- --run llm-config`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/agents/src/config/llm-config.ts packages/agents/src/__tests__/llm-config.test.ts
git commit -m "feat: getModelForRole supports anthropic and openai-compatible providers"
```

---

### Task 3: Update Subagent and Agent Model Strings

**Files:**

- Modify: `packages/agents/src/subagents/llm-subagents.ts`
- Modify: `packages/agents/src/subagents/content-generator.ts`
- Modify: `packages/agents/src/rpg-deep-agent.ts`
- Modify: `packages/agents/src/world-gen-agent.ts`
- Modify: `packages/agents/src/graph/world-gen-nodes.ts`
- Modify: `packages/agents/src/__tests__/llm-subagents.test.ts`

- [ ] **Step 1: Update `llm-subagents.ts` — replace hardcoded model strings**

Add import at top:

```typescript
import { resolveModelString } from "../config/llm-config.js";
```

Replace each factory function's hardcoded `model` field:

`createPlayerResearcherSubagent` (line 227):

```typescript
model: resolveModelString("player-researcher"),
```

`createDeepRoleplaySubagent` (line 244):

```typescript
model: resolveModelString("deep-roleplay"),
```

`createAiPlayerSubagent` (line 259):

```typescript
model: resolveModelString("ai-player"),
```

- [ ] **Step 2: Update `content-generator.ts` — replace hardcoded model string**

Add import at top:

```typescript
import { resolveModelString } from "../config/llm-config.js";
```

Replace line 50:

```typescript
model: resolveModelString("world-generator"),
```

- [ ] **Step 3: Update `rpg-deep-agent.ts` — replace hardcoded model strings**

Add import:

```typescript
import { resolveModelString } from "./config/llm-config.js";
```

Replace line 334 (`defaultModel`):

```typescript
defaultModel: resolveModelString("orchestrator"),
```

Replace line 346 (`model`):

```typescript
model: config.orchestratorModel ?? resolveModelString("orchestrator"),
```

- [ ] **Step 4: Update `world-gen-agent.ts` — replace hardcoded constant**

Add import:

```typescript
import { resolveModelString } from "./config/llm-config.js";
```

Remove the `DEFAULT_ORCHESTRATOR_MODEL` constant (line 23). Replace all usages with:

```typescript
resolveModelString("orchestrator", RPG_ROLE_DEFAULTS.orchestrator.category);
```

- [ ] **Step 5: Update `world-gen-nodes.ts` — replace local `getModel()`**

Replace the import and `getModel()` function at lines 9, 105-111:

```typescript
import { getModelForRole } from "../config/llm-config.js";
```

Replace the `getModel()` function:

```typescript
function getModel(): BaseChatModel {
  return getModelForRole("world-generator", { maxTokens: 16000 });
}
```

Add the `BaseChatModel` import:

```typescript
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
```

Remove the `ChatAnthropic` import and the `DEFAULT_MODELS` import from this file.

- [ ] **Step 6: Update `llm-subagents.test.ts` — model strings are now dynamic**

The tests currently assert exact model strings like `expect(subagent.model).toBe("anthropic:claude-haiku-4-5")`. Since model strings now come from config resolution, update tests to check format rather than exact values. In each test, add `resetConfigCache()` in `beforeEach` and assert the string contains a provider prefix:

```typescript
import { resetConfigCache } from "../config/llm-config-schema.js";

// In beforeEach:
resetConfigCache();

// Replace exact model assertions with format checks:
expect(subagent.model).toMatch(/^(anthropic|openai):/);
```

- [ ] **Step 7: Run all agent tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/agents test -- --run`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add packages/agents/src/subagents/llm-subagents.ts packages/agents/src/subagents/content-generator.ts packages/agents/src/rpg-deep-agent.ts packages/agents/src/world-gen-agent.ts packages/agents/src/graph/world-gen-nodes.ts packages/agents/src/__tests__/llm-subagents.test.ts
git commit -m "refactor: replace hardcoded model strings with config-driven resolution"
```

---

### Task 4: Update Web App AI Provider

**Files:**

- Modify: `apps/web/src/lib/ai-provider.ts`
- Modify: `apps/web/package.json` (add `@ai-sdk/openai`)

- [ ] **Step 1: Install `@ai-sdk/openai`**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter web add @ai-sdk/openai`

- [ ] **Step 2: Rewrite `ai-provider.ts` to support both providers**

The file currently exports `getAnthropicModel()`. Replace with `getModel()` and keep old name as alias.

```typescript
/**
 * AI Provider
 *
 * Creates a model instance for use with Vercel AI SDK.
 * Supports Anthropic and OpenAI-compatible providers via llm-config.json.
 * Credential chain (Anthropic): env var → Claude CLI OAuth file → Keychain → error
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { execSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import {
  loadLLMConfig,
  resolveTierConfig,
  FALLBACK_TIERS,
  type TierConfig,
} from "@mythxengine/agents/config";

/** Default model for gameplay chat */
const DEFAULT_MODEL = "claude-sonnet-4-6";

// Role-to-tier mapping is handled by resolveTierConfig from @mythxengine/agents/config.
// No local duplication needed.

/**
 * Resolve Anthropic API credentials using a fallback chain:
 * 1. ANTHROPIC_API_KEY environment variable
 * 2. Claude CLI OAuth credentials file (~/.claude/.credentials.json)
 * 3. ANTHROPIC_AUTH_TOKEN environment variable (OAuth token)
 * 4. macOS Keychain
 */
function resolveAnthropicCredentials(): { apiKey: string } | { authToken: string } {
  if (process.env.ANTHROPIC_API_KEY) {
    return { apiKey: process.env.ANTHROPIC_API_KEY };
  }

  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);
    if (creds.claudeAiOauth?.accessToken) {
      return { authToken: creds.claudeAiOauth.accessToken };
    }
  } catch {
    // continue
  }

  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return { authToken: process.env.ANTHROPIC_AUTH_TOKEN };
  }

  if (process.platform === "darwin") {
    try {
      const raw = execSync('security find-generic-password -s "Claude Code-credentials" -w', {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      const creds = JSON.parse(raw);
      if (creds.claudeAiOauth?.accessToken) {
        return { authToken: creds.claudeAiOauth.accessToken };
      }
    } catch {
      // Keychain entry not found
    }
  }

  throw new Error(
    "No Anthropic credentials found. Set ANTHROPIC_API_KEY, install Claude CLI, or set ANTHROPIC_AUTH_TOKEN."
  );
}

/**
 * Resolve API key for OpenAI-compatible providers.
 */
function resolveOpenAIKey(role?: string, tier?: string): string {
  if (role) {
    const roleKey = process.env[`RPG_LLM_API_KEY_${role.toUpperCase().replace(/-/g, "_")}`];
    if (roleKey) return roleKey;
  }
  if (tier) {
    const tierKey = process.env[`RPG_LLM_API_KEY_${tier.toUpperCase()}`];
    if (tierKey) return tierKey;
  }
  return process.env.OPENAI_API_KEY || "sk-no-key-required";
}

/**
 * Get a model instance for a specific role, using llm-config.json resolution.
 *
 * @param modelId - Override model ID (bypasses config)
 * @param role - Agent role for config-driven resolution
 * @returns A LanguageModelV1 instance for use with streamText/generateText
 */
export function getModel(modelId?: string, role?: string) {
  // resolveTierConfig handles role-to-tier lookup internally via ROLE_CATEGORIES
  const tierConfig = resolveTierConfig(role ?? "orchestrator", "smart");

  // If explicit modelId passed, use it but still respect provider from config
  const finalModel = modelId || tierConfig.model || DEFAULT_MODEL;

  if (tierConfig.provider === "openai-compatible") {
    const apiKey = resolveOpenAIKey(role, tier);
    const openai = createOpenAI({
      apiKey,
      baseURL: tierConfig.baseUrl,
      headers: tierConfig.headers,
    });
    return openai(finalModel);
  }

  // Default: Anthropic
  const creds = resolveAnthropicCredentials();
  const anthropic =
    "apiKey" in creds
      ? createAnthropic({
          apiKey: creds.apiKey,
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
          headers: tierConfig.headers,
        })
      : createAnthropic({
          authToken: creds.authToken,
          headers: { "anthropic-beta": "oauth-2025-04-20", ...tierConfig.headers },
          ...(tierConfig.baseUrl ? { baseURL: tierConfig.baseUrl } : {}),
        });

  return anthropic(finalModel);
}

/** @deprecated Use getModel() instead */
export function getAnthropicModel(modelId?: string) {
  return getModel(modelId);
}
```

- [ ] **Step 3: Update route imports if needed**

The routes import `getAnthropicModel` — the deprecated alias keeps them working. No route changes needed. Verify with:

Run: `cd /Users/kj/dev/mythxengine && grep -r "getAnthropicModel" apps/web/src/ --include="*.ts" --include="*.tsx" -l`

All files listed will continue working via the deprecated alias.

- [ ] **Step 4: Build the web app to verify**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter web build`
Expected: Build succeeds

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/ai-provider.ts apps/web/package.json pnpm-lock.yaml
git commit -m "feat: web app ai-provider supports openai-compatible providers via config"
```

---

### Task 5: Config Files and Gitignore

**Files:**

- Create: `llm-config.example.json`
- Modify: `.gitignore`

- [ ] **Step 1: Create `llm-config.example.json`**

```json
{
  "tiers": {
    "fast": {
      "provider": "openai-compatible",
      "model": "llama-3.3-70b-versatile",
      "baseUrl": "https://api.groq.com/openai/v1"
    },
    "smart": {
      "provider": "anthropic",
      "model": "claude-opus-4-6"
    },
    "creative": {
      "provider": "anthropic",
      "model": "claude-sonnet-4-6",
      "temperature": 0.85
    }
  },
  "roles": {
    "scene-framer": {
      "provider": "anthropic",
      "model": "claude-opus-4-6"
    }
  }
}
```

- [ ] **Step 2: Add `llm-config.json` to `.gitignore`**

Append to `.gitignore`:

```
llm-config.json
```

- [ ] **Step 3: Commit**

```bash
git add llm-config.example.json .gitignore
git commit -m "docs: add llm-config.example.json and gitignore llm-config.json"
```

---

### Task 6: Re-export Config Types and Build Verification

**Files:**

- Modify: `packages/agents/src/config/index.ts` (if it exists, else check main index)

- [ ] **Step 1: Verify config index exports the new schema**

Check if `packages/agents/src/config/index.ts` exists. If so, add:

```typescript
export {
  LLMConfigSchema,
  TierConfigSchema,
  ProviderTypeSchema,
  loadLLMConfig,
  resetConfigCache,
  resolveTierConfig,
  resolveModelString,
  FALLBACK_TIERS,
  type LLMConfig,
  type TierConfig,
  type ProviderType,
} from "./llm-config-schema.js";
```

- [ ] **Step 2: Build all packages**

Run: `cd /Users/kj/dev/mythxengine && pnpm build`
Expected: All packages build successfully

- [ ] **Step 3: Run all tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm test`
Expected: All tests pass

- [ ] **Step 4: Commit any remaining changes**

```bash
git add -A
git commit -m "chore: re-export config types and verify full build"
```
