# LLM Connections Redesign

**Status:** P0 + P1 + P2 shipped (resolver, server endpoints, settings UI for connections + tier/role assignment). Health-check ping is a deferred follow-up; baseUrl normalization tracked in issue #369.
**Author:** kj
**Last updated:** 2026-05-05
**Reference:** [AionUi](https://github.com/iOfficeAI/AionUi) — three-process Electron app whose `IProvider` model and connection/MCP/ACP separation we lean on

---

## 1. Background

Today, LLM wiring in mythxengine is governed by a single static
`llm-config.json` that maps three tiers (`fast`, `smart`, `creative`)
and an optional set of role overrides to `{provider, model, baseUrl,
headers}`. Two parallel codepaths read it:

- `packages/agents/src/config/llm-config.ts` builds LangChain
  `ChatAnthropic` / `ChatOpenAI` for the world-gen graph.
- `apps/web/src/lib/ai-provider.ts` builds Vercel AI SDK
  `createAnthropic` / `createOpenAI` for chat routes.

A 2026-05-05 audit ([memory: audit notes]) found:

1. Chat routes (`/api/chat`, `/api/chat/world-gen`, `/api/narrative`,
   `/api/plain-chat`) call `getAnthropicModel()` with **no role**, so
   they silently default to the smart tier. The tier system is doing
   nothing for the main chat loop.
2. The deprecated `getAnthropicModel()` is the primary call site in 4
   of 5 routes. Only `ai-companion-agent.ts:49` uses the new
   `getModel(modelId, role)` form.
3. Two "default" model constants disagree:
   `apps/web/src/lib/ai-provider.ts:21` (DEFAULT_MODEL =
   `claude-sonnet-4-6`) vs.
   `packages/agents/src/config/llm-config-schema.ts:52` (smart =
   `claude-opus-4-6`).
4. The Vercel AI SDK route forces `.chat()` over the new Responses API
   to work around a litellm-proxy incompatibility — fragile.
5. Auth fragmentation: 4-step Anthropic chain (env / Claude CLI OAuth /
   alt env / Keychain), separate 4-step OpenAI-compatible chain, plus
   a `runtimeApiKey` in-memory store that resets on server restart.
6. 10+ environment variables across `RPG_LLM_*`, `RPG_MODEL_*`,
   `ANTHROPIC_*`, `OPENAI_*`. No unified profile.
7. `role: string` accepted as raw string with no enum validation; bad
   role names silently fall back.
8. Users have no way to bring their own connection (e.g., their Claude
   Code OAuth, a personal protolabs gateway key, or a local Ollama)
   without editing a JSON file shipped inside the app.

The desktop demo just shipped with a baked-in gateway connection. That
covers the demo, but the moment a paying user wants their own keys or
a different provider, the current shape can't accommodate it without
manual file surgery.

## 2. Goals

- **Users wire LLMs entirely through the settings menu.** No JSON
  files, no environment variables, no shell. (Hard requirement.)
- **The same Connections layer powers gameplay chat AND world
  building.** The agents-package LangChain path
  (`getModelForRole("world-generator")` in
  `packages/agents/src/graph/world-gen-nodes.ts:132`) and the web-app
  Vercel AI SDK path (`getModel()` in
  `apps/web/src/lib/ai-provider.ts`) both delegate to one resolver.
  No second config plane for world-gen. (Hard requirement.)
- A single conceptual layer ("Connection") that covers Anthropic-API,
  Anthropic-OAuth (Claude Code credentials), and OpenAI-compatible
  gateways with one shape.
- Per-tier and per-role model assignment from a UI dropdown sourced
  from the user's enabled connections.
- The bundled demo gateway becomes a seeded built-in connection
  (`builtin: true`) rather than the only path.
- Role-blind routes (today's `/api/chat` etc.) get fixed for free
  because they go through the new resolver.
- Headless / CI / docker scenarios still work via a fallback config
  file — the file becomes secondary to user settings, not primary.

## 3. Non-goals (v1)

- User-configurable MCP servers in the UI (mythxengine uses MCP
  internally; AionUi-style user surface is **future work**).
- ACP-style external agent CLIs as a connection type (future work).
- Bedrock / Vertex / Gemini native connections (most cases route
  through `openai-compatible` with a `baseUrl`).
- Multi-API-key rotation per connection (post-v1 polish).
- Encrypted-at-rest API keys with OS keychain integration (post-v1;
  ship with the same plaintext-localStorage shape we have today, but
  behind an `apiKeyRef` indirection so the swap is mechanical).
- Per-conversation / per-session model overrides.

## 4. Design

### 4.1 Data model

```ts
type ConnectionKind = "anthropic" | "anthropic-oauth" | "openai-compatible";

interface Connection {
  id: string; // uuid
  kind: ConnectionKind;
  name: string; // "Protolabs gateway", "My Claude Code"
  baseUrl?: string; // optional for native anthropic
  apiKeyRef?: string; // ref into key store; v1 backing = localStorage
  oauthSource?: "claude-cli" | "keychain"; // only for kind=anthropic-oauth
  availableModels: string[]; // fetched from provider on save / refresh
  modelCapabilities?: Record<string, ModelCapability[]>; // auto-detected
  enabled: boolean;
  builtin?: boolean; // demo gateway = true (undeletable)
  health?: {
    status: "ok" | "fail" | "unknown";
    lastCheck?: string;
    latency?: number;
    error?: string;
  };
}

type ModelCapability =
  | "text"
  | "vision"
  | "function_calling"
  | "reasoning"
  | "embedding"
  | "image_generation";

interface TierRoleAssignment {
  tiers: Record<"fast" | "smart" | "creative", ConnectionModelRef>;
  roles: Partial<Record<RPGAgentRole, ConnectionModelRef>>;
}

interface ConnectionModelRef {
  connectionId: string;
  modelId: string;
}
```

### 4.2 Resolver

Replace the existing `resolveTierConfig` chain with one entry point:

```ts
function resolveModelForRole(role: RPGAgentRole): {
  connection: Connection;
  modelId: string;
} {
  // 1. role-specific override (assignment.roles[role])
  // 2. tier from ROLE_CATEGORIES[role] (assignment.tiers[category])
  // 3. fallback llm-config.json (headless/CI/docker)
  // 4. hardcoded default (FALLBACK_TIERS) — error path
}
```

`getModel()` (Vercel AI SDK) and `getModelForRole()` (LangChain) both
delegate to this. They diverge only in which SDK they wrap the result
with.

### 4.3 Storage

**Client = source of truth.** Extends today's `SettingsContext`
pattern: connections + assignments live in the existing
`rpg-mcp-settings` localStorage blob alongside display/audio/imageGen
settings.

**Server mirror.** On any change, `SettingsContext` POSTs to a new
`/api/config/llm` endpoint. The server persists to
`$RPG_MCP_DATA_DIR/llm-connections.json` so server-side resolvers
(chat routes, world-gen graph) work without round-tripping to the
client. This **replaces** the in-memory `runtimeApiKey` store, which
loses state on every server restart.

**Fallback chain at resolve time:**

1. server-mirrored user config (most cases)
2. `$RPG_MCP_DATA_DIR/llm-connections.json` direct read (cold-start
   before any client has loaded)
3. legacy `llm-config.json` (CI, docker-compose, ops scripts)
4. hardcoded `FALLBACK_TIERS` (panic path; emit warning)

### 4.4 Connection-kind specifics

| Kind                | Save flow                                                                                    | Model list fetch                                                                                 | Notes                                                        |
| ------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `anthropic`         | name + apiKey                                                                                | `GET https://api.anthropic.com/v1/models`                                                        | `x-api-key` header                                           |
| `anthropic-oauth`   | auto-detect from `~/.claude/.credentials.json` or macOS Keychain (`Claude Code-credentials`) | `GET /v1/models` with `Bearer <oauth>` + `anthropic-beta: oauth-2025-04-20`                      | Surfaced as a Connection card, not a hidden auth fallback    |
| `openai-compatible` | name + baseUrl + apiKey                                                                      | `GET ${baseUrl}/v1/models` with `/v1`, `/api/v1`, `/openai/v1` auto-fix retries (AionUi pattern) | Default for protolabs gateway, Groq, Ollama, LM Studio, vLLM |

### 4.5 Capability auto-detection

Regex on model id, AionUi-style (see `reference_aionui.md`):

```text
text             → gpt | claude | gemini | qwen | llama | mistral | deepseek
vision           → 4o | claude-3 | gemini-.*-pro | qwen-vl | llava | vision
function_calling → gpt-4 | claude-3 | gemini | qwen | deepseek
reasoning        → o1- | reasoning | think
embedding        → text- | embed | bge- | e5- | jina-
```

Capabilities are advisory in v1 (badge on the model picker, used to
sort and to gate "tools" usage warnings). User can override per model.

### 4.6 Settings UI surface

Two new tabs / sections in the settings overlay (the user's hard
requirement: "all exposed in the settings menu"):

**Tab 1 — Connections**

- List view of connections with health badge, kind icon, model count.
- "Add Connection" button → modal:
  - Kind selector (3 options).
  - Per-kind form:
    - `anthropic`: name + API key + "Test & fetch models".
    - `anthropic-oauth`: auto-detected sources listed; user picks; no
      manual entry.
    - `openai-compatible`: name + baseUrl + API key + "Test & fetch
      models". Capability checkboxes pre-filled from regex.
  - On save: hit `/v1/models` endpoint, populate `availableModels`,
    persist.
- Edit and delete (delete blocked for `builtin: true`).
- Health check button per model — pings via the conversation stream
  endpoint, records latency.

**Tab 2 — Model Assignment** (replaces / extends today's AI tab)

- Three tier dropdowns (fast / smart / creative). Each option:
  `<connection.name> · <modelId>` with capability badges.
- Collapsible "Role overrides" with one dropdown per role
  (orchestrator, world-generator, scene-framer, ai-player, …),
  defaulting to "use tier".
- "Reset to defaults" pins the demo built-in for everything.

Persistence: same SettingsContext POST pattern used today.

## 5. Implementation phases

### P0 — Backend foundation (no UI)

- Add `Connection`, `TierRoleAssignment`, `ModelCapability` schemas to
  `packages/agents/src/config/connections-schema.ts` (Zod).
- New resolver `resolveModelForRole(role)` in
  `packages/agents/src/config/connections-resolver.ts`.
- Refactor `apps/web/src/lib/ai-provider.ts`'s `getModel()` and
  `packages/agents/src/config/llm-config.ts`'s `getModelForRole()` to
  use the resolver.
- Server-side persistence: `$RPG_MCP_DATA_DIR/llm-connections.json`
  read/write helpers.
- Keep `llm-config.json` reading as fallback step 3.
- Pass `role` from every Vercel AI SDK chat route — fixes today's
  silent-default bug as a side-effect.
- Tests:
  - resolver fallback chain (4 steps) with Vitest.
  - role enum validation rejects unknown roles.
  - `getModel` and `getModelForRole` produce equivalent provider
    config for the same role.
- Acceptance: server starts with no config and resolves to fallback;
  drop a `llm-connections.json` with one connection and the chat
  route picks it up; `pnpm tsgo --noEmit` clean.

### P1 — Connections UI

- New SettingsContext slice `connections: Connection[]` with default
  seeded built-in (the demo gateway).
- New `/api/config/llm` POST endpoint persisting to the mirror file.
- Connections tab in settings overlay (`SettingsOverlay.tsx`):
  list + add modal (3 kinds) + edit + delete + health check.
- Model fetch logic in `apps/web/src/server/llm/fetch-models.ts` with
  per-kind handlers and `/v1` auto-fix.
- Migration: on first load with no connections, seed the built-in
  gateway and attempt to detect Claude Code OAuth — if found,
  auto-create an `anthropic-oauth` connection.
- Acceptance: user can add a personal anthropic API key in the UI,
  see the model list populate, toggle enabled, and chat works using
  it without touching any file.

### P2 — Tier/Role assignment UI

- SettingsContext slice `assignment: TierRoleAssignment`.
- Replace the AI tab's single "model override" field with the new
  tier+role assignment UI.
- "Reset to defaults" maps everything to the built-in gateway.
- Hot reload: changing assignment in the UI takes effect on the next
  chat turn without restart (server reads from mirror file each
  resolve, or watches for changes).
- Acceptance: user can pin `smart` to their Claude Code OAuth +
  `claude-opus-4-7` and `fast` to protolabs gateway + groq llama,
  send a chat message, and the chat hits the right model. Per-role
  override works for `world-generator`.

### P3 — Polish

- Health check ping (latency, error capture).
- Capability auto-detection refinement + manual overrides UI.
- Better Anthropic OAuth UX: detect expired tokens, prompt to
  refresh.
- Telemetry: log `{role, tier, connectionId, modelId}` to OTel for
  every LLM call (Langfuse already wired).

## 6. Migration & backwards compatibility

- `llm-config.json` continues to work as fallback step 3 — no churn
  for headless ops.
- The `runtimeApiKey` in-memory store is **deleted** in P1.
  Replacement: server reads the mirror file. No migration needed
  because the in-memory store is per-process and clients re-sync from
  localStorage on reload anyway.
- The deprecated `getAnthropicModel()` shim stays through P1 (still
  delegates to `getModel`); deletion happens in P3 once all routes
  pass `role` explicitly.
- Existing `RPG_MODEL_{ROLE}` and `RPG_MODEL_{CATEGORY}` env vars
  continue to work as overrides at resolve time (rare ops use case).

## 7. Open questions

1. **OAuth refresh.** Claude Code rotates OAuth tokens; what does the
   `anthropic-oauth` connection do when its token is stale? Read fresh
   from the file on every resolve, or cache + retry on 401? (Lean:
   read-on-resolve, it's local disk.)
2. **Embeddings.** Currently embeddings (if any) leak through Vercel
   AI SDK defaults. Out of scope for v1, but eventually they need a
   slot in the assignment too.
3. **Streaming compatibility.** litellm-proxy compat workaround in
   `ai-provider.ts:111` is an OpenAI-compatible bug. Document per
   `kind` so users know what's expected.
4. **Role enum source.** `RPGAgentRole` lives in
   `packages/agents/src/config/llm-config-schema.ts:58`. Promote it to
   `@mythxengine/types` so the UI can import it directly.
5. **Preset library.** Should "Add Connection" offer presets
   (Anthropic / Groq / Together / Fireworks / Ollama-localhost) like
   AionUi's platform dropdown? Probably yes in P1 — saves clicks and
   prevents typos in baseUrl.

## 8. Decisions locked (2026-05-05)

- **Client localStorage = source of truth.** Server mirrors via POST.
  Matches the existing pattern; works without auth.
- **`apiKeyRef` indirection from day one.** Backing store is the same
  as today (plaintext localStorage); the indirection makes future
  encryption / keychain a mechanical swap.
- **3 connection kinds at v1**: `anthropic`, `anthropic-oauth`,
  `openai-compatible`. Bedrock / Vertex / Gemini route through
  `openai-compatible` with a `baseUrl`.
- **MCP/ACP user-config is future work.** Out of this design.
- **Settings UI is the only required user-facing surface.** No JSON
  editing required for any v1 user flow.
