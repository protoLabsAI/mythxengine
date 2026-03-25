# Multi-Provider LLM Configuration

**Date:** 2026-03-24
**Status:** Draft

## Problem

All LLM inference in mythxengine is hardcoded to Anthropic. There is no way to use local models (vLLM, Ollama), fast inference providers (Groq), or mix providers across different use cases. Users cannot configure which provider/model handles which role without code changes.

## Design

### Two Provider Types

The system supports two provider types, covering all target endpoints:

- **`anthropic`** — Uses `createAnthropic()` (Vercel AI SDK) / `ChatAnthropic` (LangChain). Default when no config exists.
- **`openai-compatible`** — Uses `createOpenAI()` (Vercel AI SDK) / `ChatOpenAI` (LangChain). Covers vLLM, Ollama, Groq, and any endpoint implementing the OpenAI `/v1/chat/completions` API.

No registry, factory, or plugin system. A simple conditional selects the right SDK client based on the `provider` field.

### Two-Level Configuration

Resolution order: **per-role override > tier default > hardcoded fallback**.

Tiers define the baseline provider/model for a capability class. Role overrides let users pin specific roles to different providers without changing the tier.

### Config File: `llm-config.json`

Lives at project root (or `$RPG_MCP_DATA_DIR/llm-config.json`). Gitignored, with a committed `.example`.

```jsonc
{
  "tiers": {
    "fast": {
      "provider": "openai-compatible",
      "model": "llama-3.3-70b-versatile",
      "baseUrl": "https://api.groq.com/openai/v1",
    },
    "smart": {
      "provider": "anthropic",
      "model": "claude-opus-4-6",
    },
    "creative": {
      "provider": "anthropic",
      "model": "claude-sonnet-4-6",
      "temperature": 0.85,
    },
  },
  "roles": {
    "scene-framer": {
      "provider": "anthropic",
      "model": "claude-opus-4-6",
      "maxTokens": 4096,
    },
  },
}
```

**Schema rules:**

| Field                 | Required        | Notes                                                                       |
| --------------------- | --------------- | --------------------------------------------------------------------------- |
| `tiers`               | No              | Partial allowed — missing tiers use hardcoded fallbacks                     |
| `tiers.*.provider`    | Yes (per entry) | `"anthropic"` or `"openai-compatible"`                                      |
| `tiers.*.model`       | Yes (per entry) | Model ID string                                                             |
| `tiers.*.baseUrl`     | Conditional     | Required for `openai-compatible`, optional for `anthropic` (proxy use)      |
| `tiers.*.temperature` | No              | Overrides the role's default temperature                                    |
| `tiers.*.maxTokens`   | No              | Overrides max tokens (useful for models with different context windows)     |
| `tiers.*.headers`     | No              | `Record<string, string>` — custom headers (e.g., OpenRouter `HTTP-Referer`) |
| `roles`               | No              | Sparse map — only roles that deviate from their tier                        |
| `roles.*`             | —               | Same shape as a tier entry                                                  |

### API Key Resolution

Secrets stay in environment variables, never in the config file.

Resolution order per provider type:

**Anthropic:** `RPG_LLM_API_KEY_{ROLE}` > `RPG_LLM_API_KEY_{TIER}` > `ANTHROPIC_API_KEY` > Claude CLI OAuth > macOS Keychain

**OpenAI-compatible:** `RPG_LLM_API_KEY_{ROLE}` > `RPG_LLM_API_KEY_{TIER}` > `OPENAI_API_KEY` > empty string (for local endpoints like Ollama that don't require auth)

The Anthropic credential chain (OAuth, Keychain) already exists in `apps/web/src/lib/ai-provider.ts`. This logic is extracted into a shared `resolveAnthropicCredentials()` function so both the web app and agents package can use it. The agents package currently only reads `ANTHROPIC_API_KEY` — after this change it gains the full fallback chain.

### Hardcoded Fallbacks (No Config File)

When `llm-config.json` does not exist, the system uses the current defaults. Zero breaking change.

```typescript
const FALLBACK_TIERS = {
  fast: { provider: "anthropic", model: "claude-haiku-4-5" },
  smart: { provider: "anthropic", model: "claude-opus-4-6" },
  creative: { provider: "anthropic", model: "claude-sonnet-4-6" },
};
```

### Role-to-Tier Mapping (Changed from Current)

This spec intentionally reassigns three roles to the `creative` tier. These are generative/narrative roles that benefit from creative-tuned models and should be independently configurable from the reasoning-heavy `smart` tier.

| Role              | Previous Tier | New Tier     | Reasoning                                         |
| ----------------- | ------------- | ------------ | ------------------------------------------------- |
| orchestrator      | smart         | **smart**    | Decision-making, coordination — unchanged         |
| ai-player         | smart         | **smart**    | Reasoning for character decisions — unchanged     |
| player-researcher | fast          | **fast**     | Speed matters, simple lookups — unchanged         |
| world-generator   | smart         | **creative** | Pure generative content (was smart, now creative) |
| deep-roleplay     | creative      | **creative** | Dramatic narrative performance — unchanged        |
| combat-narrator   | fast          | **creative** | Narrative writing (was fast, now creative)        |
| scene-framer      | smart         | **creative** | Descriptive writing (was smart, now creative)     |

Users can override any of these via the `roles` section in `llm-config.json`.

### Existing Env Var Overrides

The current `RPG_MODEL_FAST`, `RPG_MODEL_SMART`, `RPG_MODEL_CREATIVE`, and `RPG_MODEL_{ROLE}` environment variables continue to work as a compatibility layer. They override the **model ID only** (not provider or baseUrl).

**Full resolution for model ID:**

```
config role override > env var role > config tier > env var tier > hardcoded fallback
```

Env vars slot between config levels so they remain useful even when a config file exists. A user who sets `RPG_MODEL_ORCHESTRATOR=claude-sonnet-4-6` can still override the smart tier's opus default without touching the config file.

## Implementation

### Files Changed

**`packages/agents/src/config/llm-config-schema.ts`** (new)

- Zod schema for `llm-config.json`
- Exported types: `LLMConfig`, `TierConfig`, `ProviderType`
- Validation function: `loadLLMConfig(configPath?: string): LLMConfig | null`

**`packages/agents/src/config/llm-config.ts`** (modified)

- Import config schema and loader
- `getModelForRole()` return type changes from `ChatAnthropic` to `BaseChatModel` (LangChain common base)
- Add `resolveProviderConfig(role, category)` — implements the two-level resolution
- Add conditional: if `provider === "openai-compatible"`, instantiate `ChatOpenAI` with `configuration.baseURL`; otherwise `ChatAnthropic`
- Config loaded once and cached in module scope
- New export: `resolveModelString(role)` — returns `"provider:model"` composite string for use in LangGraph's `createAgent` and subagent definitions. Maps config provider `"openai-compatible"` to prefix `"openai"` (matching Vercel AI SDK's `createOpenAI` provider prefix). Examples: `"anthropic:claude-opus-4-6"`, `"openai:llama-3.3-70b"`

**`packages/agents/src/subagents/llm-subagents.ts`** (modified)

- Replace hardcoded `model: "anthropic:claude-..."` strings with calls to `resolveModelString(role)`
- `createPlayerResearcherSubagent` → `resolveModelString("player-researcher")`
- `createDeepRoleplaySubagent` → `resolveModelString("deep-roleplay")`
- `createAiPlayerSubagent` → `resolveModelString("ai-player")`

**`packages/agents/src/subagents/content-generator.ts`** (modified)

- Replace hardcoded model string with `resolveModelString("world-generator")`

**`packages/agents/src/rpg-deep-agent.ts`** (modified)

- Replace hardcoded `defaultModel` and `model` strings with `resolveModelString("orchestrator")`

**`packages/agents/src/world-gen-agent.ts`** (modified)

- Replace `DEFAULT_ORCHESTRATOR_MODEL` with `resolveModelString("orchestrator")`

**`apps/web/src/lib/ai-provider.ts`** (modified)

- `getAnthropicModel()` renamed to `getModel()` (old name kept as deprecated alias)
- Loads same `llm-config.json`
- Accepts optional `role` parameter to resolve per-role config
- Returns `createOpenAI()` model when provider is `openai-compatible`, `createAnthropic()` otherwise
- Install `@ai-sdk/openai` as dependency in `apps/web`

**`llm-config.json`** (new, gitignored)

- Default config with current Anthropic setup

**`llm-config.example.json`** (new, committed)

- Annotated example showing Anthropic + Groq + Ollama setups

**`packages/agents/src/config/llm-config.test.ts`** (modified)

- Tests for both provider paths
- Tests for two-level resolution (role override > env var role > tier > env var tier > fallback)
- Tests for missing config file (fallback behavior)
- Tests for `resolveModelString()` output format
- Tests for partial tier config (missing tiers merge with fallbacks)

### Files NOT Changed

- Route files (`/api/chat`, `/api/narrative`, etc.) — they call `getModel()` which handles everything
- Tool layer, prompt layer — no LLM provider awareness needed

### Existing UI: AIConfigTab

`apps/web/src/components/settings/tabs/AIConfigTab.tsx` already has model selection, temperature, and maxTokens controls. This spec does not modify it. Future work: wire it to read/write `llm-config.json` via an API route so users can configure providers from the UI. The config file is the source of truth; the UI is a future convenience layer on top.

### New Dependency

- `@ai-sdk/openai` added to `apps/web/package.json` — provides `createOpenAI()` for OpenAI-compatible endpoints in Vercel AI SDK routes

### Config Loading

Config is loaded once per process and cached. The loader checks:

1. `$RPG_LLM_CONFIG` env var (explicit path)
2. `$RPG_MCP_DATA_DIR/llm-config.json`
3. `./llm-config.json` (project root)
4. Returns `null` if none found (triggers hardcoded fallbacks)

File is validated with Zod on load. Invalid config logs a warning and falls back to defaults.

Partial configs are valid — missing tiers are filled from hardcoded fallbacks via deep merge.

## Testing

- Unit tests for config schema validation (valid, invalid, partial tiers)
- Unit tests for two-level resolution logic including env var interleaving
- Unit tests for both provider instantiation paths (mock SDK constructors)
- Unit tests for `resolveModelString()` format for both provider types
- Unit test for fallback when no config file exists
- Unit test for partial config (one tier defined, others fallback)
- Manual verification: swap a tier to Groq/Ollama, confirm inference and streaming work

## Out of Scope

- UI for editing config (future — AIConfigTab already exists, wire to config file later)
- Provider health checks or automatic failover
- Token tracking per provider
- More than two provider types (add later if needed)
