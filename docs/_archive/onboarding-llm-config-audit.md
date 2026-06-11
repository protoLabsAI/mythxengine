> **ARCHIVED 2026-06-10** — the setup-wizard/settings proposal here shipped as the Connections work. Superseded by `docs/llm-connections-architecture.md` + `docs/llm-connections-redesign.md`. Note: issue #554 drops the Claude-subscription connection kind (OpenAI-compatible only).

# Onboarding + LLM Config Audit

> **Audit date:** 2026-05-01
> **Branch:** `docs/onboarding-llm-config-audit`
> **Purpose:** Map the current LLM-config + first-run experience and propose a setup wizard + settings UI to replace the env-var-and-edit-a-json-file workflow.

> **Update (KJ inputs):** the deliverable is a **Tauri-bundled desktop app** (`apps/desktop/`, scripts use `tauri dev` / `tauri build`; Electron was removed in PR #107 + Tauri v2 wrapper landed in PR #214). And we want to support **ACP** (Agent Client Protocol) detection of installed CLI agents — modeled after `~/dev/AionUi`'s pattern. Both reshape the wizard substantially. New "Desktop bundle constraints" + "ACP detection" sections appended below; all earlier sections still apply with the constraints noted.

## Executive summary

- **Settings UI scaffolding exists and works**: `SettingsOverlay` + tabs for Display, Audio, AI Config, Session. Persists to localStorage under `rpg-mcp-settings`. **But**: the `AIConfigTab` is a controlled UI component with implemented controls (provider/model dropdown, temperature slider, max-tokens, agent-mode toggle), but it is not wired to the backend `llm-config.json` read/write path — selections live in the overlay's local state and never reach `getModelForRole`. The real LLM config flow stays env-only.
- **Onboarding pattern exists for character creation**: the solo-wizard is a clean reducer-based 4-step flow (`WorldSelectionStep` → `ArchetypeSelectionStep` → `CharacterNameStep` → `PartyConfigStep`) at `/solo/new`. **No equivalent flow for LLM setup exists.**
- **LLM config flow is end-to-end functional but invisible to users**: `loadLLMConfig` searches `RPG_LLM_CONFIG` → `RPG_MCP_DATA_DIR/llm-config.json` → `./llm-config.json`. Schema is rich (per-tier provider/model/baseUrl/temp/maxTokens/headers, plus per-role overrides). API keys come from a chain `RPG_LLM_API_KEY_<ROLE>` > `RPG_LLM_API_KEY_<CATEGORY>` > `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` > `"placeholder"`.
- **Failure mode today is silent**: a fresh user clones, runs `pnpm dev`, navigates to `/solo/new`, picks a character, lands in chat — _and only then_ does the first agent call fail because no API key was set. No banner, no validation, no friendly path to fix.
- **The largest gap isn't the schema or the resolution chain — both are good. It's the absence of any UI surface for them.** The setup wizard, the settings tab, and the first-run gate are all missing.

---

## Settings UI inventory

| Component         | File                                                          | What it does                                                                                                                                                                                                              | Persistence                     |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `SettingsOverlay` | `apps/web/src/components/settings/SettingsOverlay.tsx:80-253` | Modal with tabbed nav                                                                                                                                                                                                     | Calls `onSave()` → localStorage |
| `SettingsButton`  | `apps/web/src/components/settings/SettingsButton.tsx:45-109`  | Triggers overlay, wires save/export/reset                                                                                                                                                                                 | n/a                             |
| `DisplayTab`      | `apps/web/src/components/settings/tabs/DisplayTab.tsx`        | Theme, viewport, screen effects, frame style                                                                                                                                                                              | via overlay                     |
| `AudioTab`        | `apps/web/src/components/settings/tabs/AudioTab.tsx`          | Master/SFX/Music volume, mute                                                                                                                                                                                             | via overlay                     |
| `AIConfigTab`     | `apps/web/src/components/settings/tabs/AIConfigTab.tsx:1-191` | Controlled UI component — model select (gpt-4 / gpt-3.5 / claude-3 / local), temperature slider, max-tokens, agent-mode toggle. Renders fine; **not wired** to `llm-config.json` (writes go to overlay local state only). | via overlay (but unused)        |
| `SessionTab`      | `apps/web/src/components/settings/tabs/SessionTab.tsx`        | Session info, clear data, export, reset defaults                                                                                                                                                                          | n/a                             |
| `SettingsContext` | `apps/web/src/contexts/SettingsContext.tsx:200-219`           | Global state, loads from `rpg-mcp-settings` localStorage key                                                                                                                                                              | localStorage                    |

**Hard rule:** today's settings persist client-side only. No backend round-trip when something changes.

**What's missing from settings**: provider selection, API-key input, tier mapping, PixelGen URL, key validation/test.

---

## Solo-wizard inventory (reusable onboarding pattern)

| Step                     | File                                                             | State produced                                                      |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| `WorldSelectionStep`     | `apps/web/src/components/solo-wizard/WorldSelectionStep.tsx`     | `worldId`                                                           |
| `ArchetypeSelectionStep` | `apps/web/src/components/solo-wizard/ArchetypeSelectionStep.tsx` | `archetypeId`                                                       |
| `CharacterNameStep`      | `apps/web/src/components/solo-wizard/CharacterNameStep.tsx`      | `characterName`                                                     |
| `PartyConfigStep`        | `apps/web/src/components/solo-wizard/PartyConfigStep.tsx`        | `aiParty[]`                                                         |
| `WizardProgress`         | `apps/web/src/components/solo-wizard/WizardProgress.tsx`         | progress bar                                                        |
| `wizardReducer`          | `apps/web/src/components/solo-wizard/types.ts:150-317`           | reducer + serializable state, `canProceed()`, `canNavigateToStep()` |

**Mounted at** `/solo/new`. Reducer pattern, sequential unlock, validation per step. **Highly reusable** for an LLM-setup wizard — same shell, different steps.

---

## LLM config flow today

```text
loadLLMConfig(configPath?)
  ├─ explicit configPath param (overwrites cache)
  ├─ $RPG_LLM_CONFIG env
  ├─ $RPG_MCP_DATA_DIR/llm-config.json
  └─ ./llm-config.json (cwd at startup)

→ cached for process lifetime → resolved via:

resolveTierConfig(role, category, configPath?)
  ├─ config.roles[role]      (per-role override)
  ├─ config.tiers[category]  (per-tier mapping)
  └─ FALLBACK_TIERS[category] (hardcoded last resort)

→ resolveModelId(role, category, tierConfig, override?)
  1. modelIdOverride
  2. RPG_MODEL_<ROLE>          (env override per role)
  3. tierConfig.model
  4. RPG_MODEL_<CATEGORY>      (env override per category)
  5. FALLBACK_TIERS[category].model

→ getModelForRole(role) instantiates ChatAnthropic or ChatOpenAI
```

**Role → category mapping** (`packages/agents/src/config/llm-config-schema.ts:58-66`):

| Role              | Category |
| ----------------- | -------- |
| orchestrator      | smart    |
| ai-player         | smart    |
| player-researcher | fast     |
| world-generator   | creative |
| deep-roleplay     | creative |
| combat-narrator   | creative |
| scene-framer      | creative |

**API-key chain** (`packages/agents/src/config/llm-config.ts:161-188`):

```text
For openai-compatible:
  OPENAI_API_KEY = RPG_LLM_API_KEY_<ROLE>
                || RPG_LLM_API_KEY_<CATEGORY>
                || OPENAI_API_KEY
                || "placeholder"   ← runtime failure on use

For anthropic:
  ANTHROPIC_API_KEY = RPG_LLM_API_KEY_<ROLE>
                   || RPG_LLM_API_KEY_<CATEGORY>
                   || options.apiKey
                   || ANTHROPIC_API_KEY
```

**Current `apps/web/llm-config.json`**: routes all three tiers to protolabs (`https://api.proto-labs.ai/v1`) with `protolabs/fast` for fast+creative, `protolabs/smart` for smart. Auth via `OPENAI_API_KEY`.

**Other key env-var consumers in apps/web/src**:

| Path                            | Reference                                  | Behavior on miss          |
| ------------------------------- | ------------------------------------------ | ------------------------- |
| `app/api/generate/run/route.ts` | `ANTHROPIC_API_KEY`                        | 500 with explicit message |
| `app/api/chat/route.ts`         | `ANTHROPIC_API_KEY`                        | 503 with explicit message |
| `server/imagegen/handler.ts`    | `PIXELGEN_URL` (default `http://ava:7863`) | HTTP error on first use   |

---

## First-run experience today

**Scenario: user clones, runs `pnpm dev`** —

1. Dev server starts on port 3000.
2. Home page loads → main menu.
3. User navigates to `/solo/new` → 4-step character creation completes (DB-seeded worlds + archetypes are bundled, so this works without keys).
4. User submits → SoloView opens at `/solo/<sessionId>`.
5. User sends first chat message → `/api/chat` invokes `getModelForRole("orchestrator")`.
6. **If `ANTHROPIC_API_KEY` is missing**: 503 error returned to client. UI shows "an error occurred."
7. Image gen: same pattern — silent until first call to `/api/worlds/.../image`, then HTTP error.

**Currently required to be true before `pnpm dev`**:

1. Node + pnpm installed
2. DB seeded (worlds + archetypes already bundled)
3. API key in `apps/web/.env`
4. PixelGen reachable (only if image-gen features used)

**No warnings, no UI prompts, no checks. Failures appear at the moment of first feature use, not at startup.**

---

## Proposed onboarding: LLM setup wizard

Reuse the solo-wizard pattern. Mount as a separate route, e.g. `/setup/llm`, gated by a first-run detection (no config file exists, OR existing config can't be reached).

**4 steps:**

1. **Provider selection** — Anthropic (recommended for new users), OpenAI, OpenAI-compatible (protolabs / Groq / Ollama / vLLM / custom), or "Skip — I've already set env vars."
2. **API key input** — masked input, "Test connection" button that hits a small `/api/config/test-key` route which calls the chosen provider with a 1-token request and reports success/failure inline.
3. **Tier mapping** — auto-pick reasonable defaults per provider (Anthropic: opus/sonnet/sonnet; OpenAI: gpt-5/gpt-5-mini/gpt-5-mini; Protolabs: smart/fast/fast). Allow advanced override but don't make it mandatory.
4. **Review + save** — show the resolved config + "Save & start." On save, write to `<DATA_DIR>/llm-config.json` (matching the existing search-order's tier-2 fallback) AND update env via a "what to put in your `.env`" copy block for the API key.

**Open architecture decisions** (need to land before implementation):

| Question                                   | Options                                                                                                 | Recommendation                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Where does the user's API key go?          | (a) `.env` file with copy-paste, (b) localStorage encrypted, (c) backend-side encrypted file            | **(a) for OSS / self-hosted**. localStorage is wrong for an API key. Encrypted backend file is right for a hosted product but premature. |
| Where does the saved `llm-config.json` go? | `<DATA_DIR>/llm-config.json` (matches existing fallback chain) vs. `apps/web/llm-config.json` (current) | **`<DATA_DIR>/llm-config.json`** — keeps user config separate from repo defaults.                                                        |
| Hot-reload or restart?                     | (a) Reload on next request, (b) full server restart                                                     | **(a)** — `loadLLMConfig` already caches per process; add `resetConfigCache()` call after writing. Already exported.                     |
| First-run gate where?                      | (a) Middleware redirects to `/setup/llm`, (b) Banner on home page, (c) Both                             | **(c)** — middleware redirect on first run (no config), banner if config exists but key invalid.                                         |
| Skip flag?                                 | yes/no                                                                                                  | **yes** — power users with env vars already set should be able to bypass.                                                                |

---

## Proposed settings tab: "AI Provider"

Replace the stub `AIConfigTab` (or add a new tab next to it).

**Sections:**

1. **Provider status** — current provider, current per-tier model, baseUrl. "Configure…" button → re-opens the wizard.
2. **API key management** — masked display (`sk-***...****abcd`), "Change key" → modal input, "Test" button.
3. **Tier model display** — table of `fast` / `smart` / `creative` showing current model, provider, baseUrl. "Edit" link to wizard step 3.
4. **Image generation** — PixelGen URL input + "Test connection" button. Currently env-only; expose here.
5. **Advanced (collapsible)** — per-role overrides, custom headers, temperature defaults.

**Persistence**: writes to `<DATA_DIR>/llm-config.json` via a new `POST /api/config` route. Server-side calls `resetConfigCache()` so the next agent invocation picks up the new values without restart.

**API key persistence**: this is the harder one. Options:

- A) Write the key into `.env` (simplest, requires no encryption strategy, requires restart for env vars to reload)
- B) Store encrypted in `<DATA_DIR>/secrets.json` (proper but adds key management)
- C) Don't store — re-prompt every session (worst UX)

I'd lean **B** for a self-hosted product — encrypt at rest with a machine-derived key (`crypto.subtle` + a salt file), no plaintext on disk. But **A** is fine for v0 if we're explicit that API keys are env-only.

---

## Punch list (ordered by leverage)

### Block-publish or first-impression critical

1. **`/setup/llm` wizard route + components.** New `apps/web/src/components/llm-setup-wizard/` mirroring `solo-wizard` structure (reducer, step components, progress bar). 4 steps as above. **S–M (3–5h)**
2. **First-run detection middleware.** If no `llm-config.json` is reachable AND no `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` in env, redirect from `/` to `/setup/llm`. **S (1h)**
3. **`POST /api/config` route + config-save helper.** Writes `<DATA_DIR>/llm-config.json` and calls `resetConfigCache()`. **S (1–2h)**
4. **`POST /api/config/test-key` route.** Single 1-token completion against the proposed provider/model/key, returns success/error/latency. Used by wizard step 2 and settings "Test" button. **S (1–2h)**

### Should-fix-soon

5. **Replace `AIConfigTab` stub with real binding.** Reads from `/api/config`, writes through `POST /api/config`. Renders provider/model status, per-tier mapping, API key controls. **M (3–4h)**
6. **PixelGen URL surface in settings.** Same pattern as API key — masked display, change form, test button hitting `/api/config/test-pixelgen`. **S (1h)**
7. **Config-error banner on home page.** If `getModelForRole` would return the `"placeholder"` key OR a tier resolves to FALLBACK_TIERS without env vars set, show a "Your AI provider isn't configured — finish setup" banner with a CTA to `/setup/llm`. **S (1h)**

### Defer-but-document

8. **API-key encryption-at-rest** (option B above). Adds a small `secrets.json` with machine-derived encryption. Worth doing before any "ship to other people's machines" milestone. **M (2–3h)**
9. **Per-role overrides UI.** Advanced section in settings letting users pick a different model for `world-generator` vs. `orchestrator` etc. Schema already supports it. **L (2–3h)**
10. **Config import/export.** Export the full config (sans secrets) as JSON, import to apply on a fresh setup. **S (1h)**

### Already-fine, no work

- Schema (`llm-config-schema.ts`) — supports everything we need.
- Config loader + caching — works.
- Tier/role resolution — works.
- Solo-wizard pattern — directly reusable.

---

## Files this implies creating / modifying

**Create:**

```text
apps/web/src/components/llm-setup-wizard/
  index.ts
  types.ts                  # reducer + state-machine
  LLMSetupWizard.tsx        # shell (re-usable from /setup/llm + settings "Configure...")
  ProviderSelectStep.tsx
  APIKeyInputStep.tsx       # with test-button → /api/config/test-key
  TierMappingStep.tsx       # auto-fill + override
  ReviewStep.tsx            # final state + save
apps/web/src/app/(frontend)/setup/llm/page.tsx
apps/web/src/app/api/config/route.ts                # GET + POST
apps/web/src/app/api/config/test-key/route.ts
apps/web/src/app/api/config/test-pixelgen/route.ts
apps/web/src/middleware.ts (or update existing)     # first-run redirect
packages/agents/src/config/llm-config-io.ts         # writeLLMConfig, validateLLMConfig
```

**Modify:**

```text
apps/web/src/components/settings/tabs/AIConfigTab.tsx   # replace stub
apps/web/src/contexts/SettingsContext.tsx              # add LLM config slice
apps/web/src/app/(frontend)/page.tsx                   # config-error banner
packages/agents/src/config/llm-config-schema.ts        # export resetConfigCache (already done — verify)
```

---

## Recommended next move

**Phase 1 (one PR):** items 1–4 above. The wizard + first-run gate + save/test endpoints. This alone gets us from "edit a `.env` to make it work" to "open the app, click through 4 steps, click Save, play."

**Phase 2 (separate PR):** items 5–7. The settings tab rewrite + PixelGen surface + error banner. Polish for the "I want to change my key later" flow.

**Phase 3 (later, when ready to harden):** items 8–10. Encryption, per-role overrides, import/export.

The Phase 1 work is the highest leverage by a wide margin — it's what makes the product installable by anyone other than us.

## Update: desktop bundle constraints

`apps/desktop/` builds via Tauri (`tauri dev` / `tauri build` in `package.json`). The bundled-desktop posture changes the original audit's recommendations meaningfully:

| Concern                               | Web context                                 | Desktop bundle context                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where does saved config live?         | `<DATA_DIR>/llm-config.json` (`./data/...`) | OS app-data dir — `~/Library/Application Support/MythxEngine/` (macOS), `%APPDATA%/MythxEngine/` (Windows), `~/.config/MythxEngine/` (Linux). Tauri: `app_config_dir()` from `@tauri-apps/api/path`. |
| Where do API keys go?                 | `.env` (with copy-paste from the wizard)    | **OS keychain.** Tauri: `tauri-plugin-keyring` or `tauri-plugin-stronghold`. Plain-text `.env` editing isn't a desktop UX.                                                                           |
| How does the app know it's first-run? | localStorage flag + cwd config check        | "Does the OS app-data config dir contain an `llm-config.json`?" — clean signal because the dir is empty on first install.                                                                            |
| Hot-reload vs restart?                | `resetConfigCache()` works                  | Same — config is read by the same agents code path; no restart needed.                                                                                                                               |
| `.env` bundle path?                   | dev only                                    | Bundled `.env` is **read-only** inside the asar/binary. We must NEVER prompt the user to edit a bundled file. All config writes must go to user-space.                                               |

**Implication for the wizard's "where does the API key go?" question (open from the original audit):**

- Web/dev: the recommendation was option A (write `.env`).
- Desktop bundle: option A is wrong. **API key must go in the OS keychain.** Reading it from there at runtime is what `getModelForRole` already expects — `loadLLMConfig` resolves provider-specific env vars (`ANTHROPIC_API_KEY` for the Anthropic path, `OPENAI_API_KEY` for openai-compatible / protolabs, plus `RPG_LLM_API_KEY_<ROLE>` and `RPG_LLM_API_KEY_<CATEGORY>` overrides). The wiring: keychain → provider-specific env injection on app start (a Tauri command that runs before the Next.js process starts, or an early step in the Tauri-bundled Node side). The keychain entry itself should be keyed by provider so a user with both Anthropic + OpenAI providers can store both.

**Implication for the "where does saved config live?":**

- Set `RPG_MCP_DATA_DIR` to the OS app-data dir at app startup. The existing `loadLLMConfig` search order (`RPG_LLM_CONFIG` → `RPG_MCP_DATA_DIR/llm-config.json` → `./llm-config.json`) then finds it correctly. **No code changes needed in `packages/agents/`.**

---

## Update: ACP (Agent Client Protocol) — bigger UX win than provider-config

KJ flagged that we should detect installed CLI agents the way `~/dev/AionUi` does. Surveyed it. Their architecture is the right primitive for us too.

### What ACP gives us

The Agent Client Protocol is a JSON-RPC-over-stdio protocol that lets a host app (us) talk to local CLI agents (Claude Code, Qwen Code, Codex, Goose, Cursor, etc.) as subprocesses. The user's existing CLI auth carries over — **no API key prompt needed for users who already have a CLI agent installed.**

**This is the killer first-run UX.** A user who already has Claude Code authenticated on their machine boots MythxEngine, the wizard detects `claude` on their PATH, asks "Want to use Claude Code (already authenticated)?" — they click yes, never see an API-key field.

### How AionUi does it

Direct refs:

| File                                                             | What it does                                                                                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/dev/AionUi/src/process/agent/acp/AcpDetector.ts`              | Batch-checks `command -v <cli>` (POSIX) / `where` (Windows) for known CLI agents. Returns the set of detected ones.                                                             |
| `~/dev/AionUi/src/common/types/acpTypes.ts` (`ACP_BACKENDS_ALL`) | Catalog of supported backends: `claude` (Claude Code), `qwen` (Qwen Code), `codex` (OpenAI codex bridge), `goose` (Block's Goose), `cursor` (Cursor's `agent`). Easy to extend. |
| `~/dev/AionUi/src/process/agent/acp/AcpAdapter.ts`               | The runtime that talks to a detected CLI via the protocol.                                                                                                                      |
| `~/dev/AionUi/src/process/acp/runtime/AcpRuntime.ts`             | Session lifecycle, message routing, tool calls.                                                                                                                                 |
| dep: `@agentclientprotocol/sdk@^0.18.2`                          | Official ACP SDK from Zed.                                                                                                                                                      |

The detector is small (~100 lines), batches the availability check into a single shell invocation on POSIX, has a Windows fallback to `where` + PowerShell. Worth porting nearly as-is.

### Reshape the wizard

The 4-step provider-first wizard becomes a **detect-first** wizard:

```text
Step 1: Detection
  ├─ Run AcpDetector — list all CLI agents found on PATH
  ├─ If ≥1 found: present them as cards ("Claude Code", "Qwen Code", ...)
  │     User picks one → DONE, skip steps 2-4
  └─ If 0 found OR user chooses "I'll provide an API key instead":
        proceed to Step 2

Step 2: Provider Selection (only if no ACP CLI used)
  Anthropic / OpenAI / OpenAI-compatible / Custom

Step 3: API Key Input + Test
  Same as before. Persists to OS keychain (desktop) or .env (web/dev).

Step 4: Tier Mapping (only if non-trivial — collapse to "use defaults")

Step 5: Review + Save
```

Most users go Step 1 → done. Power users / users without a CLI installed go through 2-5.

### Implementation impact

**New components/code** beyond the original audit:

```text
apps/desktop/src/keychain.ts                  (Tauri keyring wrapper)
apps/desktop/src/acp/                         (ports of AionUi's detector + adapter)
  AcpDetector.ts
  AcpAdapter.ts
  acpTypes.ts                                 (ACP_BACKENDS catalog)
packages/agents/src/runtime/acp-runtime.ts    (route agent calls to ACP CLI subprocess instead of LangChain)
apps/web/src/components/llm-setup-wizard/
  DetectStep.tsx                              (NEW — the new step 1)
  +1 dep: @agentclientprotocol/sdk
```

**Routing implication:** `getModelForRole(role)` currently returns a `BaseChatModel` (LangChain). For ACP, the role gets dispatched to a subprocess instead. Cleanest: introduce a `getAgentForRole(role)` that returns either a LangChain model OR an ACP runtime handle, and the orchestrator code paths branch on the type. Or: write a LangChain-compatible adapter for ACP so the existing tool-call infra "just works." AionUi went the runtime-handle route; the adapter approach is more invasive but lets us keep a single code path.

**Don't have to commit to one OR the other** — the LLM-config story (provider + API key) and the ACP story (detected CLI) can live alongside each other. The wizard offers ACP as the preferred path; the `llm-config.json` resolution chain stays as the fallback.

### Updated punch list

Phase 0 (precursor): **port AionUi's `AcpDetector` to `apps/desktop/src/acp/`** and surface the detection results to a test page. Validates the primitive in our context before building UI on top. **S–M (3-4h)**

Phase 1 (revised):

1. **Detect step in the wizard.** Mounts the ported `AcpDetector`, lists found CLIs, lets user pick. **S (1-2h)**
2. **ACP runtime adapter.** Either the runtime-handle route or the LangChain-compatible adapter. **M–L (4-8h)** depending on approach.
3. **Provider/API-key fallback path.** Same as the original Phase 1 but starts from the wizard's "I'll provide a key instead" branch, with API key going to OS keychain via a Tauri keyring plugin, not `.env`. **S–M (3-4h)**
4. **First-run gate** — middleware redirect when (no `llm-config.json` AND no detected ACP CLI AND no env keys). **S (1h)**

Phase 2 (settings tab) and Phase 3 (encryption etc.) are unchanged from the original audit.

### Recommended decision sequence

1. **Pick the ACP integration shape.** Runtime-handle (cleaner, matches AionUi, but more code paths in the orchestrator) vs. LangChain-compatible adapter (single code path, adapter complexity). My read: runtime-handle is the right call — the abstractions are fundamentally different (a subprocess with its own tool surface vs. a model API). Forcing them into the same shape papers over real differences.
2. **Confirm the LLM-config story stays as the fallback.** Yes — users without a CLI agent still need the provider+key path. The two coexist. Wizard prefers ACP, falls back to provider config when ACP isn't available or the user opts out.

Once those two decisions are made, Phase 0 (port the detector) becomes the natural first PR.
